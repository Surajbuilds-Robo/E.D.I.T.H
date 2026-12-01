"""Local Speech-to-Text engine powered by faster-whisper and Silero VAD."""

from __future__ import annotations

import io
import logging
import os
import shutil
import subprocess
import tempfile
import threading
import wave
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from voice.speech_to_text.vad import SileroVADDetector, TARGET_SAMPLE_RATE, get_vad_detector

logger = logging.getLogger(__name__)

MAX_AUDIO_BYTES = int(os.getenv("EDITH_STT_MAX_BYTES", str(10 * 1024 * 1024)))  # 10 MB
MAX_AUDIO_DURATION_SECONDS = float(os.getenv("EDITH_STT_MAX_DURATION", "120.0"))
ALLOWED_AUDIO_EXTENSIONS = {".wav", ".webm", ".ogg", ".opus", ".mp3", ".m4a", ".mp4", ".flac"}
ALLOWED_CONTENT_TYPES = {
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/webm",
    "video/webm",
    "audio/ogg",
    "application/ogg",
    "audio/opus",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/flac",
    "application/octet-stream",
}


class AudioValidationError(ValueError):
    """Raised when uploaded audio fails format, size, or decoding validation."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class TranscriptionResult:
    """Structured result from local speech-to-text transcription."""

    text: str
    language: str | None
    language_probability: float
    duration_seconds: float
    has_speech: bool
    segments: list[dict[str, object]] = field(default_factory=list)


def validate_audio_upload(
    audio_bytes: bytes,
    filename: str | None = None,
    content_type: str | None = None,
) -> str:
    """Validate audio payload size, extension, and MIME type; return normalized extension."""
    if not audio_bytes:
        raise AudioValidationError("Audio payload is empty.", status_code=400)

    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise AudioValidationError(
            f"Audio payload exceeds maximum allowed size of {MAX_AUDIO_BYTES // (1024 * 1024)} MB.",
            status_code=413,
        )

    ext = Path(filename or "").suffix.lower()
    mime = (content_type or "").split(";")[0].strip().lower()

    if ext and ext not in ALLOWED_AUDIO_EXTENSIONS:
        raise AudioValidationError(
            f"Unsupported audio file extension '{ext}'. Allowed: {sorted(ALLOWED_AUDIO_EXTENSIONS)}",
            status_code=415,
        )

    if mime and mime not in ALLOWED_CONTENT_TYPES:
        raise AudioValidationError(
            f"Unsupported audio content type '{mime}'.",
            status_code=415,
        )

    if not ext and not mime:
        raise AudioValidationError(
            "Unable to determine audio format. Provide a filename extension or Content-Type.",
            status_code=415,
        )

    return ext or ".wav"


def decode_audio_to_pcm16_16khz(audio_bytes: bytes, ext: str = ".wav") -> np.ndarray:
    """
    Decode supported audio bytes into 16 kHz mono float32 PCM in [-1.0, 1.0].
    Uses fast pure-Python `wave` decoding for 16 kHz mono PCM16 WAV and `ffmpeg` otherwise.
    """
    if ext == ".wav" and audio_bytes[:4] == b"RIFF":
        try:
            with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
                channels = wf.getnchannels()
                sample_width = wf.getsampwidth()
                sample_rate = wf.getframerate()
                n_frames = wf.getnframes()
                if channels == 1 and sample_width == 2 and sample_rate == TARGET_SAMPLE_RATE:
                    duration = n_frames / float(sample_rate)
                    if duration > MAX_AUDIO_DURATION_SECONDS:
                        raise AudioValidationError(
                            f"Audio duration ({duration:.1f}s) exceeds {MAX_AUDIO_DURATION_SECONDS:.0f}s limit.",
                            status_code=413,
                        )
                    pcm_bytes = wf.readframes(n_frames)
                    return np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        except AudioValidationError:
            raise
        except Exception:
            # Fall through to ffmpeg for non-standard WAV headers
            pass

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise AudioValidationError(
            "ffmpeg is required to decode non-16kHz-mono-WAV audio formats.",
            status_code=500,
        )

    with tempfile.TemporaryDirectory(prefix="edith_stt_") as tmp_dir:
        in_path = Path(tmp_dir) / f"input{ext}"
        in_path.write_bytes(audio_bytes)
        cmd = [
            ffmpeg_bin,
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(in_path),
            "-ac",
            "1",
            "-ar",
            str(TARGET_SAMPLE_RATE),
            "-f",
            "s16le",
            "pipe:1",
        ]
        try:
            proc = subprocess.run(cmd, capture_output=True, timeout=20, check=False)
        except subprocess.TimeoutExpired as exc:
            raise AudioValidationError("Audio decoding timed out.", status_code=408) from exc

        if proc.returncode != 0 or not proc.stdout:
            err_msg = proc.stderr.decode("utf-8", errors="replace").strip()
            raise AudioValidationError(
                f"Invalid or unreadable audio stream{': ' + err_msg if err_msg else '.'}",
                status_code=400,
            )

        pcm = np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0
        duration = len(pcm) / float(TARGET_SAMPLE_RATE)
        if duration > MAX_AUDIO_DURATION_SECONDS:
            raise AudioValidationError(
                f"Audio duration ({duration:.1f}s) exceeds {MAX_AUDIO_DURATION_SECONDS:.0f}s limit.",
                status_code=413,
            )
        return pcm


class FasterWhisperSTTEngine:
    """
    Modular local Speech-to-Text engine backed by faster-whisper and Silero VAD.
    """

    def __init__(
        self,
        model_size: str | None = None,
        device: str | None = None,
        compute_type: str | None = None,
        vad_detector: SileroVADDetector | None = None,
    ):
        self.model_size = model_size or os.getenv("EDITH_STT_MODEL", "base")
        self.device = device or os.getenv("EDITH_STT_DEVICE", "cpu")
        self.compute_type = compute_type or os.getenv("EDITH_STT_COMPUTE_TYPE", "int8")
        self.vad_detector = vad_detector or get_vad_detector()
        self._model = None
        self._lock = threading.Lock()

    def is_loaded(self) -> bool:
        return self._model is not None

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        with self._lock:
            if self._model is not None:
                return
            from faster_whisper import WhisperModel

            logger.info(
                "[STT] Loading faster-whisper model=%s device=%s compute_type=%s",
                self.model_size,
                self.device,
                self.compute_type,
            )
            self._model = WhisperModel(
                self.model_size,
                device=self.device,
                compute_type=self.compute_type,
            )

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str | None = None,
        content_type: str | None = None,
        language: str | None = None,
        use_vad: bool = True,
    ) -> TranscriptionResult:
        """Validate, decode, optionally VAD-filter, and transcribe audio bytes."""
        ext = validate_audio_upload(audio_bytes, filename=filename, content_type=content_type)
        pcm = decode_audio_to_pcm16_16khz(audio_bytes, ext=ext)
        duration_seconds = round(len(pcm) / float(TARGET_SAMPLE_RATE), 3)

        if len(pcm) == 0:
            return TranscriptionResult(
                text="",
                language=language,
                language_probability=0.0,
                duration_seconds=0.0,
                has_speech=False,
                segments=[],
            )

        audio_for_stt = pcm
        if use_vad:
            vad_res = self.vad_detector.detect_speech(pcm, sample_rate=TARGET_SAMPLE_RATE)
            if not vad_res.has_speech or vad_res.speech_audio is None:
                return TranscriptionResult(
                    text="",
                    language=language,
                    language_probability=0.0,
                    duration_seconds=duration_seconds,
                    has_speech=False,
                    segments=[],
                )
            audio_for_stt = vad_res.speech_audio

        normalized_lang = language.strip().lower() if isinstance(language, str) and language.strip() else None
        if normalized_lang == "auto":
            normalized_lang = None

        self._ensure_loaded()
        with self._lock:
            segments_iter, info = self._model.transcribe(
                audio_for_stt,
                language=normalized_lang,
                beam_size=5,
                vad_filter=False,
            )
            segments_list = []
            text_parts = []
            for seg in segments_iter:
                seg_text = seg.text.strip()
                if seg_text:
                    text_parts.append(seg_text)
                segments_list.append(
                    {
                        "start": round(float(seg.start), 3),
                        "end": round(float(seg.end), 3),
                        "text": seg_text,
                    }
                )

        transcript = " ".join(text_parts).strip()
        detected_lang = getattr(info, "language", normalized_lang)
        lang_prob = round(float(getattr(info, "language_probability", 0.0) or 0.0), 4)

        return TranscriptionResult(
            text=transcript,
            language=detected_lang,
            language_probability=lang_prob,
            duration_seconds=duration_seconds,
            has_speech=bool(transcript),
            segments=segments_list,
        )


_default_stt: FasterWhisperSTTEngine | None = None
_stt_singleton_lock = threading.Lock()


def get_stt_engine() -> FasterWhisperSTTEngine:
    """Return process-wide singleton FasterWhisperSTTEngine."""
    global _default_stt
    if _default_stt is None:
        with _stt_singleton_lock:
            if _default_stt is None:
                _default_stt = FasterWhisperSTTEngine()
    return _default_stt

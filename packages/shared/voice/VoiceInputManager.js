/**
 * VoiceInputManager: Lazy microphone permission + MediaRecorder capture + STT handoff.
 * Never requests microphone access on startup; always releases MediaStream tracks on stop/cancel.
 */

import { AudioState } from "./AudioStateManager.js";

function pickRecorderMimeType(MediaRecorderCtor) {
  if (!MediaRecorderCtor || typeof MediaRecorderCtor.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const mime of candidates) {
    if (MediaRecorderCtor.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export class VoiceInputManager {
  /**
   * @param {{
   *   sttEngine: import("./SpeechToTextEngine.js").SpeechToTextEngine,
   *   audioStateManager: import("./AudioStateManager.js").AudioStateManager,
   *   voiceConfig?: import("./VoiceConfiguration.js").VoiceConfiguration,
   *   mediaDevices?: MediaDevices,
   *   MediaRecorderCtor?: typeof MediaRecorder
   * }} deps
   */
  constructor({
    sttEngine,
    audioStateManager,
    voiceConfig = null,
    mediaDevices = null,
    MediaRecorderCtor = null,
  }) {
    if (!sttEngine || !audioStateManager) {
      throw new Error("VoiceInputManager requires sttEngine and audioStateManager.");
    }
    this._sttEngine = sttEngine;
    this._audioStateManager = audioStateManager;
    this._voiceConfig = voiceConfig;
    this._mediaDevices = mediaDevices;
    this._MediaRecorderCtor = MediaRecorderCtor;

    this._stream = null;
    this._recorder = null;
    this._chunks = [];
    this._cancelled = false;
  }

  _resolveMediaDevices() {
    if (this._mediaDevices) return this._mediaDevices;
    if (typeof navigator !== "undefined" && navigator.mediaDevices) {
      return navigator.mediaDevices;
    }
    return null;
  }

  _resolveMediaRecorder() {
    if (this._MediaRecorderCtor) return this._MediaRecorderCtor;
    if (typeof globalThis !== "undefined" && globalThis.MediaRecorder) {
      return globalThis.MediaRecorder;
    }
    return null;
  }

  _releaseStream() {
    if (this._stream) {
      try {
        const tracks = typeof this._stream.getTracks === "function" ? this._stream.getTracks() : [];
        for (const track of tracks) {
          try {
            track.stop();
          } catch {}
        }
      } catch {}
      this._stream = null;
    }
  }

  isRecording() {
    return Boolean(this._recorder && this._recorder.state === "recording");
  }

  async startRecording() {
    if (this.isRecording()) {
      return;
    }

    const mediaDevices = this._resolveMediaDevices();
    const MediaRecorderCtor = this._resolveMediaRecorder();

    if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function" || !MediaRecorderCtor) {
      const msg = "Microphone capture is not supported in this environment.";
      this._audioStateManager.setError(msg);
      throw new Error(msg);
    }

    this._cancelled = false;
    this._chunks = [];

    let stream;
    try {
      stream = await mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const isDenied =
        err?.name === "NotAllowedError" ||
        err?.name === "PermissionDeniedError" ||
        /denied|permission/i.test(err?.message || "");
      const msg = isDenied
        ? "Microphone permission denied. Enable microphone access to use voice input."
        : err?.message || "Could not access microphone.";
      this._audioStateManager.setError(msg);
      throw new Error(msg);
    }

    this._stream = stream;
    const mimeType = pickRecorderMimeType(MediaRecorderCtor);
    const recorder = mimeType
      ? new MediaRecorderCtor(stream, { mimeType })
      : new MediaRecorderCtor(stream);

    recorder.ondataavailable = (event) => {
      if (event?.data && event.data.size > 0) {
        this._chunks.push(event.data);
      }
    };

    this._recorder = recorder;
    recorder.start(250);
    this._audioStateManager.setState(AudioState.LISTENING);
  }

  async stopAndTranscribe() {
    if (!this._recorder) {
      this._releaseStream();
      this._audioStateManager.reset();
      return null;
    }

    const recorder = this._recorder;
    this._recorder = null;
    const mimeType = recorder.mimeType || "audio/webm";

    const audioBlob = await new Promise((resolve) => {
      const finalize = () => {
        this._releaseStream();
        if (this._cancelled || this._chunks.length === 0) {
          resolve(null);
          return;
        }
        const blob = new Blob(this._chunks, { type: mimeType });
        resolve(blob);
      };

      if (recorder.state === "inactive") {
        finalize();
        return;
      }

      recorder.onstop = finalize;
      try {
        recorder.stop();
      } catch {
        finalize();
      }
    });

    if (this._cancelled) {
      this._audioStateManager.reset();
      return null;
    }

    if (!audioBlob || audioBlob.size === 0) {
      this._audioStateManager.reset();
      return { text: "", has_speech: false };
    }

    this._audioStateManager.setState(AudioState.PROCESSING);
    const cfg = this._voiceConfig?.getConfig?.() || {};

    try {
      const result = await this._sttEngine.transcribe(audioBlob, {
        language: cfg.language && cfg.language !== "auto" ? cfg.language : undefined,
        useVad: cfg.useVad !== undefined ? cfg.useVad : true,
      });
      this._audioStateManager.reset();
      return result;
    } catch (err) {
      this._audioStateManager.setError(err?.message || "Speech transcription failed.");
      throw err;
    }
  }

  cancel() {
    this._cancelled = true;
    const recorder = this._recorder;
    this._recorder = null;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.onstop = null;
        recorder.stop();
      } catch {}
    }
    this._chunks = [];
    this._releaseStream();
    this._audioStateManager.reset();
  }
}

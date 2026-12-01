/**
 * Text-to-Speech Engine interface and Backend Piper WAV playback adapter.
 */

import { AudioState } from "./AudioStateManager.js";

export class TextToSpeechEngine {
  async speak(_text, _options = {}) {
    throw new Error("TextToSpeechEngine.speak() must be implemented.");
  }

  stop() {}
}

export class BackendTextToSpeechEngine extends TextToSpeechEngine {
  /**
   * @param {{
   *   synthesizeFn: (text: string, options?: { voice?: string, speed?: number }) => Promise<Blob|ArrayBuffer>,
   *   audioStateManager?: import("./AudioStateManager.js").AudioStateManager,
   *   createAudio?: (url: string) => { play: () => Promise<void>, pause: () => void, currentTime: number, onended: any, onerror: any }
   * }} deps
   */
  constructor({ synthesizeFn, audioStateManager = null, createAudio = null }) {
    super();
    if (typeof synthesizeFn !== "function") {
      throw new Error("BackendTextToSpeechEngine requires a synthesizeFn.");
    }
    this._synthesizeFn = synthesizeFn;
    this._audioStateManager = audioStateManager;
    this._createAudio = createAudio;
    this._currentAudio = null;
    this._currentObjectUrl = null;
    this._cancelled = false;
  }

  async speak(text, options = {}) {
    const cleanText = typeof text === "string" ? text.trim() : "";
    if (!cleanText) return;

    this.stop();
    this._cancelled = false;

    const audioData = await this._synthesizeFn(cleanText, options);
    if (this._cancelled) return;

    const blob =
      typeof Blob !== "undefined" && audioData instanceof Blob
        ? audioData
        : new Blob([audioData], { type: "audio/wav" });

    if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      throw new Error("Audio playback URL API is unavailable in this environment.");
    }

    const objectUrl = URL.createObjectURL(blob);
    this._currentObjectUrl = objectUrl;

    const audio = this._createAudio
      ? this._createAudio(objectUrl)
      : new Audio(objectUrl);
    this._currentAudio = audio;

    this._audioStateManager?.setState(AudioState.SPEAKING);

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        if (this._currentObjectUrl === objectUrl) {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {}
          this._currentObjectUrl = null;
        }
        if (this._currentAudio === audio) {
          this._currentAudio = null;
        }
      };

      audio.onended = () => {
        cleanup();
        if (this._audioStateManager?.getState() === AudioState.SPEAKING) {
          this._audioStateManager.reset();
        }
        resolve();
      };

      audio.onerror = () => {
        cleanup();
        this._audioStateManager?.setError("Audio playback failed.");
        reject(new Error("Audio playback failed."));
      };

      Promise.resolve(audio.play()).catch((err) => {
        cleanup();
        this._audioStateManager?.setError(err?.message || "Audio playback was blocked.");
        reject(err);
      });
    });
  }

  stop() {
    this._cancelled = true;
    if (this._currentAudio) {
      try {
        this._currentAudio.pause();
        this._currentAudio.currentTime = 0;
        this._currentAudio.onended = null;
        this._currentAudio.onerror = null;
      } catch {}
      this._currentAudio = null;
    }
    if (this._currentObjectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(this._currentObjectUrl);
      } catch {}
      this._currentObjectUrl = null;
    }
    if (this._audioStateManager?.getState() === AudioState.SPEAKING) {
      this._audioStateManager.reset();
    }
  }
}

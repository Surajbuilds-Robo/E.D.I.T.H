/**
 * Shared Voice Configuration Manager.
 * Phase 1 Privacy Rule: wakeWordEnabled is strictly locked to false.
 */

export const DEFAULT_VOICE_CONFIG = Object.freeze({
  wakeWordEnabled: false,
  autoSpeakResponse: false,
  language: "auto",
  ttsVoice: "",
  voiceSpeed: 1.0,
  useVad: true,
});

const STORAGE_KEY = "edith_voice_config_v1";

export class VoiceConfiguration {
  constructor(storage = null, storageKey = STORAGE_KEY) {
    this._storage = storage;
    this._storageKey = storageKey;
    this._config = { ...DEFAULT_VOICE_CONFIG };
    this._listeners = new Set();
    this._load();
  }

  _getStorage() {
    if (this._storage) return this._storage;
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    return null;
  }

  _load() {
    const store = this._getStorage();
    if (!store) return;
    try {
      const raw = store.getItem(this._storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        this._config = this._sanitize({ ...DEFAULT_VOICE_CONFIG, ...parsed });
      }
    } catch {
      this._config = { ...DEFAULT_VOICE_CONFIG };
    }
  }

  _save() {
    const store = this._getStorage();
    if (!store) return;
    try {
      store.setItem(this._storageKey, JSON.stringify(this._config));
    } catch {
      // Ignore storage quota errors
    }
  }

  _sanitize(cfg) {
    const speedNum = Number(cfg.voiceSpeed);
    const clampedSpeed = Number.isFinite(speedNum)
      ? Math.min(2.0, Math.max(0.5, speedNum))
      : 1.0;

    return {
      // Wake-word detection must remain disabled in Phase 1
      wakeWordEnabled: false,
      autoSpeakResponse: Boolean(cfg.autoSpeakResponse),
      language: typeof cfg.language === "string" && cfg.language.trim() ? cfg.language.trim() : "auto",
      ttsVoice: typeof cfg.ttsVoice === "string" ? cfg.ttsVoice.trim() : "",
      voiceSpeed: clampedSpeed,
      useVad: cfg.useVad !== undefined ? Boolean(cfg.useVad) : true,
    };
  }

  getConfig() {
    return { ...this._config };
  }

  updateConfig(partial = {}) {
    this._config = this._sanitize({ ...this._config, ...partial });
    this._save();
    this._notify();
    return this.getConfig();
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this._listeners.add(listener);
    listener(this.getConfig());
    return () => this._listeners.delete(listener);
  }

  _notify() {
    const snapshot = this.getConfig();
    for (const listener of this._listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn("[VoiceConfiguration] Listener error:", err);
      }
    }
  }
}

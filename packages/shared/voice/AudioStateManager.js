/**
 * Shared Audio State Manager for E.D.I.T.H. Phase 1 Voice Foundation.
 * Supports: IDLE, LISTENING, PROCESSING, SPEAKING, ERROR.
 */

export const AudioState = Object.freeze({
  IDLE: "idle",
  LISTENING: "listening",
  PROCESSING: "processing",
  SPEAKING: "speaking",
  ERROR: "error",
});

const VALID_STATES = new Set(Object.values(AudioState));

export class AudioStateManager {
  constructor(initialState = AudioState.IDLE) {
    this._state = VALID_STATES.has(initialState) ? initialState : AudioState.IDLE;
    this._error = null;
    this._listeners = new Set();
  }

  getState() {
    return this._state;
  }

  getError() {
    return this._error;
  }

  getSnapshot() {
    return {
      state: this._state,
      error: this._error,
    };
  }

  setState(nextState, errorMessage = null) {
    if (!VALID_STATES.has(nextState)) {
      throw new Error(`Invalid AudioState: ${nextState}`);
    }
    this._state = nextState;
    this._error = nextState === AudioState.ERROR ? (errorMessage || "Voice error") : null;
    this._notify();
    return this.getSnapshot();
  }

  setError(errorMessage) {
    return this.setState(AudioState.ERROR, errorMessage);
  }

  reset() {
    return this.setState(AudioState.IDLE, null);
  }

  subscribe(listener) {
    if (typeof listener !== "function") {
      return () => {};
    }
    this._listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this._listeners.delete(listener);
    };
  }

  _notify() {
    const snapshot = this.getSnapshot();
    for (const listener of this._listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn("[AudioStateManager] Listener error:", err);
      }
    }
  }
}

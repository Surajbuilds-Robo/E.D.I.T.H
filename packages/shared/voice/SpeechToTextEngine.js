/**
 * Speech-to-Text Engine interface and Backend faster-whisper adapter.
 */

export class SpeechToTextEngine {
  async transcribe(_audioInput, _options = {}) {
    throw new Error("SpeechToTextEngine.transcribe() must be implemented.");
  }
}

export class BackendSpeechToTextEngine extends SpeechToTextEngine {
  /**
   * @param {(blobOrFile: any, options: { language?: string, useVad?: boolean }) => Promise<any>} transcribeFn
   */
  constructor(transcribeFn) {
    super();
    if (typeof transcribeFn !== "function") {
      throw new Error("BackendSpeechToTextEngine requires a transcribeFn.");
    }
    this._transcribeFn = transcribeFn;
  }

  async transcribe(audioBlob, options = {}) {
    if (!audioBlob || (typeof audioBlob.size === "number" && audioBlob.size === 0)) {
      throw new Error("Recorded audio is empty.");
    }
    return this._transcribeFn(audioBlob, options);
  }
}

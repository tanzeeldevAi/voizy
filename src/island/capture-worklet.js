'use strict';
/**
 * Runs on the audio thread: hands the microphone to the island in frames of
 * 1024 samples (64 ms at 16 kHz). The modern replacement for ScriptProcessor,
 * which Chromium has deprecated.
 */
class VoizyCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(1024);
    this.n = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf.slice(0));
          this.n = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('voizy-capture', VoizyCapture);

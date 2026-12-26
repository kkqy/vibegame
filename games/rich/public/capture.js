// 每 40 毫秒发送一帧 16 kHz 的单声道语音，独立于浏览器的实际采样率。
class VoiceCapture extends AudioWorkletProcessor {
  frame = new Int16Array(640)
  index = 0
  time = 0
  sum = 0
  count = 0
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const v of channel) {
      this.sum += v
      this.count++
      this.time += 16000
      if (this.time >= sampleRate) {
        this.time -= sampleRate
        this.frame[this.index++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767
        this.sum = this.count = 0
        if (this.index === 640) {
          this.port.postMessage(this.frame.buffer, [this.frame.buffer])
          this.frame = new Int16Array(640)
          this.index = 0
        }
      }
    }
    return true
  }
}
registerProcessor('voice-capture', VoiceCapture)

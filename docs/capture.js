class Capture extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.start = options.processorOptions.start
    this.data = new Float32Array(4096)
    this.size = 0
    this.done = false
    this.port.onmessage = ({data}) => {
      if (data === 'stop') {
        this.done = true
        if (this.size) this.port.postMessage(this.data.slice(0, this.size))
        this.port.postMessage('end')
      }
    }
  }
  process(inputs) {
    if (this.done) return false
    const frame = inputs[0]?.[0]
    if (!frame) return true
    for (let i = Math.max(0, this.start - currentFrame); i < frame.length; i++) {
      this.data[this.size++] = frame[i]
      if (this.size === this.data.length) {
        this.port.postMessage(this.data, [this.data.buffer])
        this.data = new Float32Array(4096)
        this.size = 0
      }
    }
    return true
  }
}
registerProcessor('hmm-capture', Capture)

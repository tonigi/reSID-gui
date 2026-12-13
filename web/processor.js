class SidProcessor extends AudioWorkletProcessor {
  constructor({processorOptions}) {
    super();
    // WASI libc links file operations, but the synth has no file descriptors.
    const badFd = () => 8;
    const sid = new WebAssembly.Instance(processorOptions, {
      wasi_snapshot_preview1: {fd_close:badFd, fd_seek:badFd, fd_write:badFd}
    }).exports;
    sid._initialize();
    this.sid = sid;
    this.regs = sid.registers();
    this.out = sid.samples();
    this.model = 0;
    this.remaining = 0;
    this.port.onmessage = ({data})=>{
      this.model = data.model;
      new Uint8Array(sid.memory.buffer,this.regs,25).set(data.regs);
    };
  }

  process(inputs,outputs) {
    const channel = outputs[0][0];
    const sid = this.sid;
    const n = channel.length;
    if (n>2048 || sid.render(this.model,this.regs,this.out,n)!==n) {
      this.port.postMessage({error:'reSID rendering failed'});
      return false;
    }
    const pcm = new Int16Array(sid.memory.buffer,this.out,n);
    for (let i=0;i<n;i++) channel[i]=pcm[i]/32768;
    this.remaining -= n;
    if (this.remaining<=0) {
      this.remaining += 2400;
      const values = [25,26,27,28].map(i=>sid.read_register(i));
      this.port.postMessage({values,samples:channel});
    }
    return true;
  }
}
registerProcessor('resid',SidProcessor);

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
    this.input = sid.input_samples();
    this.model = 0;
    this.taps = sid.voice_samples();
    this.block = new Float32Array(4*1024);
    this.used = 0;
    this.starts = [-1,-1,-1];
    this.keys = [0,0,0];
    this.port.onmessage = ({data})=>{
      const regs = new Uint8Array(sid.memory.buffer,this.regs,25);
      for (let i=0;i<3;i++) {
        const ctrl = 7*i+4;
        if ((data.regs[ctrl]&1) && (!(regs[ctrl]&1) || this.keys[i]!==data.keys[i] || this.model!==data.model))
          this.starts[i] = this.used;
      }
      this.keys = data.keys;
      this.model = data.model;
      regs.set(data.regs);
    };
  }

  process(inputs,outputs) {
    const channel = outputs[0][0];
    const sid = this.sid;
    const n = channel.length;
    const source = inputs[0]?.[0];
    if (source) {
      const input = new Int16Array(sid.memory.buffer,this.input,n);
      for (let i=0;i<n;i++)
        input[i] = Math.max(-32768,Math.min(32767,source[i]*32768));
    }
    if (n>2048 || sid.render(this.model,this.regs,this.out,n,source ? 1 : 0)!==n) {
      this.port.postMessage({error:'reSID rendering failed'});
      return false;
    }
    const pcm = new Int16Array(sid.memory.buffer,this.out,n);
    for (let i=0;i<n;i++) channel[i]=pcm[i]/32768;
    // Send contiguous blocks to the UI. A trigger can occur partway through one.
    for (let offset=0;offset<n;) {
      const count = Math.min(1024-this.used,n-offset);
      for (let i=0;i<3;i++) {
        const start = this.taps + 4*(i*2048+offset);
        this.block.set(new Float32Array(sid.memory.buffer,start,count),1024*i+this.used);
      }
      this.block.set(channel.subarray(offset,offset+count),3072+this.used);
      offset += count;
      this.used += count;
      if (this.used===1024) {
        const values = [25,26,27,28].map(i=>sid.read_register(i));
        this.port.postMessage({values,block:this.block,starts:this.starts});
        this.used = 0;
        this.starts.fill(-1);
      }
    }
    return true;
  }
}
registerProcessor('resid',SidProcessor);

"""Compare the web build with native reSID using Node's WebAssembly runtime."""
import subprocess

from build_sid import ROOT
from engine import audio


def test_web():
    expected = bytearray()
    for model in (0, 1):
        for gate in (1, 0):
            regs = [69, 29, 0, 8, 32 + gate, 38, 165] + [0] * 17 + [15]
            for _ in range(80):
                expected.extend(audio(model, regs, 128))
    actual = subprocess.check_output(["node", "-e", """
const wasm = new WebAssembly.Module(require('fs').readFileSync('web/sid.wasm'));
const badFd = () => 8;
const sid = new WebAssembly.Instance(wasm, {
  wasi_snapshot_preview1: {fd_close:badFd, fd_seek:badFd, fd_write:badFd}
}).exports;
sid._initialize();
const regs = sid.registers(), out = sid.samples();
for (const model of [0,1]) {
  for (const gate of [1,0]) {
    const bytes = new Uint8Array(sid.memory.buffer, regs, 25);
    bytes.set([69,29,0,8,32+gate,38,165]);
    bytes[24] = 15;
    for (let i=0; i<80; i++) {
      if (sid.render(model,regs,out,128,0)!==128) throw Error('short render');
      if (gate && i===79) {
        const tap = new Float32Array(sid.memory.buffer,sid.voice_samples(),3*2048);
        if (!tap.subarray(0,128).some(x=>Math.abs(x)>0.1)) throw Error("missing voice");
        for (const offset of [2048,4096]) {
          if (tap.subarray(offset,offset+128).some(x=>x!==0)) throw Error("voice leakage");
        }
      }
      process.stdout.write(Buffer.from(new Uint8Array(sid.memory.buffer,out,256)));
    }
  }
}
// Exercise the actual worklet, including the first render's memory growth.
global.AudioWorkletProcessor = class { port = {postMessage() {}} };
global.registerProcessor = (_,Processor)=>global.Processor=Processor;
require('./web/processor.js');
const processor = new Processor({processorOptions:wasm});
const tone = Float32Array.from({length: 480}, (_,i)=>0.5*Math.sin(i*Math.PI/24));
const channel = new Float32Array(tone.length);
for (const model of [0,1]) {
  function amplitude(route, mode) {
    const regs = Array(25).fill(0);
    regs[22] = 220;
    regs[23] = route;
    regs[24] = mode | 15;
    processor.port.onmessage({data:{model,regs,keys:[0,0,0]}});
    for (let i=0;i<20;i++) processor.process([[tone]],[[channel]]);
    return Math.max(...channel)-Math.min(...channel);
  }
  if (amplitude(0,0)<0.05) throw Error('missing dry input');
  if (amplitude(8,0)>0.01) throw Error('external audio bypassed filter');
  if (amplitude(8,16)<0.05) throw Error('missing low-pass input');
}
"""], cwd=ROOT)
    assert expected == actual


if __name__ == "__main__":
    test_web()

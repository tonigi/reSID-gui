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
      if (sid.render(model,regs,out,128)!==128) throw Error('short render');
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
"""], cwd=ROOT)
    assert expected == actual


if __name__ == "__main__":
    test_web()

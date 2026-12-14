from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def build(web=False):
    src = ROOT / "reSID/src"
    dest = ROOT / ".build"
    dest.mkdir(exist_ok=True)
    lib = ROOT / "web/sid.wasm" if web else dest / "sid.so"
    sources = [ROOT / "bridge.cc", *sorted(src.glob("*.cc"))]
    sources.remove(src / "version.cc")
    template = src / "siddefs.h.in"
    inputs = [*sources, *src.glob("*.h"), template, Path(__file__)]
    if lib.exists() and all(p.stat().st_mtime < lib.stat().st_mtime for p in inputs):
        return lib
    config = template.read_text()
    for key, value in dict(INLINING=1, INLINE="inline", BRANCH_HINTS=0,
                           FPGA_CODE=0, CONSTEXPR="const", CONSTEVAL="",
                           CONSTINIT="").items():
        config = config.replace(f"@RESID_{key}@", str(value))
    (dest / "siddefs.h").write_text(config.replace("@HAVE_BUILTIN_EXPECT@", "0"))
    compiler = ["c++", "-shared", "-fPIC"]
    if web:
        compiler = ["uv", "run", "--no-project", "--with", "ziglang==0.14.1", "python", "-m", "ziglang", "c++",
                    "-s", "-target", "wasm32-wasi", "-mexec-model=reactor",
                    "-fno-exceptions", "-fno-threadsafe-statics",
                    "-Wl,--export=render", "-Wl,--export=read_register",
                    "-Wl,--export=registers", "-Wl,--export=samples",
                    "-Wl,--export=voice_samples", "-Wl,--export=input_samples"]
    subprocess.run([*compiler, "-std=c++17", "-O3",
                    "-I", dest, "-I", src, *sources, "-o", lib], check=True)
    return lib


if __name__ == "__main__":
    build(web=True)

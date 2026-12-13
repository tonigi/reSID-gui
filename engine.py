import ctypes
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent


def build():
    src = ROOT / "reSID/src"
    dest = ROOT / ".build"
    dest.mkdir(exist_ok=True)
    lib = dest / "sid.so"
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
    subprocess.run(["c++", "-std=c++17", "-O3", "-shared", "-fPIC",
                    "-I", dest, "-I", src, *sources, "-o", lib], check=True)
    return lib


_library = ctypes.CDLL(str(build()))
read_register = _library.read_register
read_register.argtypes = [ctypes.c_int]
_render = _library.render
_render.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_int]


def audio(model, registers, frames):
    output = ctypes.create_string_buffer(frames * 2)
    if _render(model, bytes(registers), output, frames) != frames:
        raise RuntimeError("reSID sample generation failed")
    return output.raw

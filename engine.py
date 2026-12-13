import ctypes

from build_sid import build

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

# reSID GUI

> **LLM-generated software** — OpenAI Codex generated the Python GUI,
> C++ bridge, and smoke test. The [reSID emulator](https://github.com/daglem/reSID)
> is an existing third-party project included as a Git submodule.

A three-voice Python and Qt synthesizer using the checked-out reSID C++ emulator.
Requires uv and a C++17 compiler (Xcode Command Line Tools on macOS, g++ on Linux).

```sh
git submodule update --init
uv run main.py
```

The first run installs PySide6 and builds the native library in .build.
Audio uses a PAL clock (985248 Hz) and 48 kHz mono output.

Hold A W S E D F T G Y H U J K to play a chromatic octave from C to C,
or hold an on-screen key. Polyphonic mode assigns each note to the first
free enabled voice. Layer mode plays all enabled voices together. Try
setting voice 2 to +12 semitones and voice 3 to −12.

Pulse width affects the Pulse waveform. Check Send to filter on each voice
you want to process with the shared filter. The sliders show SID register
values except for the pitch offset in semitones.

Run the smoke test with `QT_QPA_PLATFORM=offscreen uv run test_synth.py`.

## Registers

Open **Registers** to see the 25 writable bytes ($D400–$D418). Unchecked
rows follow the synth controls. Check a row to hold its current value and
edit it in hexadecimal. Hover over the register name for bit assignments.
Overrides remain active when you close the editor. The main window shows
the number of overrides. Uncheck a row or use **Clear overrides** to
return control to the synth. A control register override also takes over
the gate bit, so releasing a key may leave a note sounding.

The four read-only values ($D419–$D41C) come from reSID and refresh every
50 ms while the editor is open. POTX and POTY have no attached paddles.
The external audio input is unconnected.

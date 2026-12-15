# reSID-playground

When the [Commodore 64](https://en.wikipedia.org/wiki/Commodore_64) went on
sale in 1982, it came with a programmable synthesizer on a single chip.
Bob Yannes designed the [Sound Interface Device (SID)](https://en.wikipedia.org/wiki/MOS_Technology_6581)
at MOS Technology. Each of its three voices had its own oscillator and volume
envelope. All three shared an analog filter.

A single chord could use up all three voices. To leave room for a bass line
and a melody, game composers programmed one voice to cycle rapidly through
the notes of a chord. The resulting rippling arpeggios became a hallmark
of Commodore 64 game music.

The SID found a second life in [chiptune](https://en.wikipedia.org/wiki/Chiptune)
music. Musicians still compose for the original hardware, and emulators such
as [reSID](https://github.com/daglem/reSID) let them write and play SID music
on modern computers.

> **LLM-generated software** — OpenAI Codex generated the Python GUI,
> browser app, C++ bridge, and tests. The [reSID emulator](https://github.com/daglem/reSID)
> is an existing third-party project included as a Git submodule.

## Browser version

Select the **Dynamical systems lab** tab to experiment with the
three oscillators. Compare the phase plots with the audio spectrum, then
close the Sync loop and test how a silent voice can change a sounding one.

The **Blocks** view follows the SID’s fixed loop V1 → V2 → V3 → V1.
Edit Hz inside a block. Click **Ring** on an arrow to flip the receiving
triangle according to the source phase, or **Sync** to reset its phase.
A dashed line means both switches are off. Switch to **Sliders** to tune
the same patch. The small traces preview the trio before register overrides.

In **Triangle trio**, play **Shifting sync** and click **Sweep V3**. The
third oscillator slides from 457 to 257 Hz and back. Try the same sweep
with Ring Mod off. The sound changes while the predicted resets stay the
same. In **Broken chain**, raise V2 from 110 to 330 Hz and watch V3’s reset
count. The plot models 12 ms from zero phase each time. The audio uses
the running reSID chip. Stop the trio or switch to **Synth** to restore your voice settings.

In **Phase portrait**, pick **Unison** to draw a diagonal. Raise V2 by
1 Hz and choose a long trail to watch the line drift across the square.
Opposite edges meet when a phase wraps. Orange dots mark forced resets.
Switch to **Waveform** and toggle Ring Mod to see the triangle flips.
Colour the path by the third voice’s phase to see where it is in its cycle
when the other two meet. This independent model follows the trio at ⅛
speed, including while silent, before register overrides and envelopes.

[Play reSID-playground](https://tonigi.github.io/reSID-playground/). GitHub Actions builds and tests the synth on pushes to main and deploys a self-contained HTML file to GitHub Pages.

To build and serve locally from the repository root

```sh
git submodule update --init
uv run --no-project python/build_sid.py
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

Open [localhost:8765](http://127.0.0.1:8765/) and click **Enable audio**.
The synth runs entirely in an AudioWorklet. Remote hosting requires HTTPS
and the server must serve `.wasm` as `application/wasm`.
Each voice has its own piano and octave selector. Computer keys default to Voice 1, even when notes overlap. You can target
another voice, play polyphonically, or layer all enabled voices. Hold Shift to sustain notes played on the computer keyboard or the on-screen pianos. Release Shift to let go of sustained notes. In Registers, press Enter to
commit a hex edit. Panic releases notes and clears overrides.

Each voice has Ring Mod and hard Sync controls. Voice 3 drives voice 1,
voice 1 drives voice 2, and voice 2 drives voice 3. For Ring Mod, select
Triangle on the receiving voice and adjust the source voice’s semitones.
For Sync, hold a note and sweep the receiving voice’s semitones.

Enable **Send to filter** on a voice, then mix low-pass (LP), band-pass
(BP) and high-pass (HP) outputs in any combination. Clearing all three
silences routed voices. **Mute dry Voice 3** silences Voice 3 only when
it bypasses the filter, so it can still modulate Voice 1.

Under **External input**, use **Load WAV** or choose **Record**, allow
microphone access, then choose **Stop recording**. The tab keeps one clip
in memory until you replace it or reload. Nothing is uploaded. **Play**
feeds the clip into the SID’s mono EXT IN at the selected gain. Turn on
**Loop** and **Send to filter** to sweep the cutoff over a repeating clip.
The microphone is never monitored live. Panic stops playback or recording.

Each voice has a scope and a scrolling spectrogram above its piano. Both
capture the oscillator after its envelope and before the shared filter.
A key press or rising gate restarts the display. The scope follows rising
zero crossings after the first trace. Select a 5–200 ms window to inspect
individual cycles or the envelope. The spectrogram shows about four seconds
of history, with low frequencies at the bottom and new samples on the right.
Brighter colors indicate stronger components. The last spectrum remains
visible after release. The header scope shows the final mix. Below the mixer,
the final output scope and spectrogram track the audio sent to the speakers,
including voices that bypass the filter. Hover over a setting or register
to see its tooltip.

To reproduce the Pages deployment, run `uv run --no-project python/bundle_web.py`
after compiling WebAssembly. It writes `.build/pages/index.html` with the
audio worklet, WebAssembly, display code, styles and license embedded.

To rebuild from source, initialize the submodule and run
`uv run --no-project python/build_sid.py` (downloads a pinned Zig compiler).
With Node.js and a native C++ compiler installed, run
`uv run --no-project python/test_web.py` to compare audio against native reSID.

## Desktop version

The last Python-only release is tagged `python-v0.1.0`.

A three-voice Python and Qt synthesizer using the checked-out reSID C++ emulator.
Requires uv and a C++17 compiler (Xcode Command Line Tools on macOS, g++ on Linux).

```sh
git submodule update --init
uv run --directory python main.py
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

Run the smoke test with `QT_QPA_PLATFORM=offscreen uv run --directory python test_synth.py`.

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
External audio input is available only in the web version.

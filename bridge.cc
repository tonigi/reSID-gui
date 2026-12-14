#include "sid.h"
using namespace reSID;

#ifdef __wasm__
static float taps[3][2048];
static short external[2048];
extern "C" short* input_samples() { return external; }
extern "C" float* voice_samples() { return taps[0]; }

class Instrument : public SID {
public:
    int last_input = 0;

    // Follow SID::clock_interpolate, interpolating EXT IN at the PAL clock
    // rate between successive 48 kHz samples.
    short clock_input(int next) {
        sample_offset += cycles_per_sample;
        const int ticks = sample_offset >> FIXP_SHIFT;
        sample_offset &= FIXP_MASK;
        for (int t = 1; t <= ticks; ++t) {
            input(last_input + (next - last_input) * t / ticks);
            clock();
            if (t >= ticks - 1) {
                sample_prev = sample_now;
                sample_now = output();
            }
        }
        last_input = next;
        return sample_prev + ((static_cast<long long>(sample_offset) *
            (sample_now - sample_prev)) >> FIXP_SHIFT);
    }

    void capture(int frame) {
        for (int i = 0; i < 3; ++i)
            taps[i][frame] = voice[i].output() / 524288.0f;
    }
};
#else
using Instrument = SID;
#endif

static Instrument& chip() {
    static Instrument sid;
    return sid;
}

extern "C" int read_register(int address) {
    return chip().read(address);
}

extern "C" int render(int model, const unsigned char* regs, short* out, int frames
#ifdef __wasm__
                      , int connected
#endif
                      ) {
    Instrument& sid = chip();
    static int current = -1;
    static int previous[25];
    if (model != current) {
        sid.set_chip_model(model ? MOS8580 : MOS6581);
        sid.reset();
        if (!sid.set_sampling_parameters(985248, SAMPLE_INTERPOLATE, 48000))
            return -1;
        current = model;
        for (auto& value : previous) value = -1;
    }
    for (int i = 0; i < 25; ++i) {
        if (previous[i] == regs[i]) continue;
        sid.write(i, regs[i]);
        sid.clock(); // Commit delayed 8580 writes before the next register.
        previous[i] = regs[i];
    }
    int cycles = frames * 21 + 32;
#ifdef __wasm__
    if (frames > 2048) return -1;
    sid.set_voice_mask(connected ? 0x0f : 0x07);
    if (!connected) sid.last_input = 0;
    // Sample the three envelope-scaled oscillator outputs before the filter.
    for (int i = 0; i < frames; ++i) {
        if (connected) out[i] = sid.clock_input(external[i]);
        else if (sid.clock(cycles, out + i, 1) != 1) return -1;
        sid.capture(i);
    }
    return frames;
#else
    return sid.clock(cycles, out, frames);
#endif
}

#ifdef __wasm__
extern "C" unsigned char* registers() {
    static unsigned char data[25];
    return data;
}

extern "C" short* samples() {
    static short buffer[2048];
    return buffer;
}
#endif

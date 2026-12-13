#include "sid.h"
using namespace reSID;

static SID& chip() {
    static SID sid;
    return sid;
}

extern "C" int read_register(int address) {
    return chip().read(address);
}

extern "C" int render(int model, const unsigned char* regs, short* out, int frames) {
    SID& sid = chip();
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
    return sid.clock(cycles, out, frames);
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

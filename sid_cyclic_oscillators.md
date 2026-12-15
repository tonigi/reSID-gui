# Cyclic oscillator networks in the SID

The MOS 6581/8580 SID has three oscillators connected in a directed cycle:

```text
        OSC 1
       ↗     ↘
    OSC 3 ← OSC 2
```

Each connection can independently implement ring modulation (source phase MSB controls the destination triangle polarity), hard synchronization (source MSB rising edge resets the destination phase accumulator), or both.

## 1. Cyclic ring modulation

Enable ring modulation on all three oscillators, with triangle waveforms:

$$
\begin{aligned}
y_1&=T(\phi_1)S(\phi_3)\\
y_2&=T(\phi_2)S(\phi_1)\\
y_3&=T(\phi_3)S(\phi_2)
\end{aligned}
$$

Here $T$ is a triangle wave and $S$ is a bipolar square wave. This creates three interlocking families of sum and difference frequencies.

| Frequencies (Hz) | Expected effect |
|---|---|
| 220, 220, 220 | Phase-dependent harmonic synthesis |
| 220, 221, 223 | Slowly evolving interference patterns |
| 220, 330, 440 | Harmonic metallic textures |
| 220, 311, 537 | Inharmonic, bell-like textures |
| 220, 3, 5 | Audio-rate and sub-audio rhythmic modulation |

**There is no dynamical feedback here:** ring modulation affects the waveform output, not the underlying phase accumulator.

## 2. Closed-loop hard synchronization

Enable SYNC on all three oscillators. Each oscillator evolves independently between reset events:

$$\dot{\phi}_i=\omega_i$$

Whenever its predecessor crosses the synchronization threshold (the phase MSB rising edge), the idealized reset rule is:

$$\phi_i\leftarrow 0$$

There is no designated master oscillator. Instead, there is a directed network of pulse-coupled oscillators.

Depending on frequencies and initial phases, possible phenomena to investigate include:

- **Emergent synchronization:** a collective rhythm not explicitly assigned to any oscillator.
- **Rotating waves:** reset events circulating around the ring.
- **Oscillator suppression:** an oscillator is repeatedly reset before reaching its own triggering threshold.
- **Symmetry breaking:** nominally identical oscillators developing different phase trajectories.
- **Long-period limit cycles:** complicated repeating patterns arising from simple reset rules.

These are research hypotheses, not verified behaviors of physical SID hardware. The idealized model also omits SID-specific clocked synchronization edge cases.

## 3. Combine synchronization and ring modulation

Use the synchronization network to generate collective dynamics and ring modulation to translate those dynamics into an audible signal.

| Parameter | OSC 1 | OSC 2 | OSC 3 |
|---|---:|---:|---:|
| Frequency | 200 Hz | 301 Hz | 457 Hz |
| Waveform | Triangle | Triangle | Triangle |
| Sync | On | On | On |
| Ring modulation | On | On | On |

Slowly sweep one frequency while keeping the other two fixed. This could reveal abrupt transitions between different synchronization regimes, expressed as sudden changes in timbre.

This experimental patch has not been verified on physical SID hardware.

## 4. Generalize beyond SID

A software synthesizer inspired by SID could replace hard resets with continuous phase coupling:

$$\dot{\phi}_i=\omega_i+K_i\sin(\phi_{i-1}-\phi_i-\alpha_i)$$

with periodic boundary conditions.

This gives a directed Kuramoto-like ring with controllable coupling strength and phase frustration. Further extensions include time-delayed coupling, adaptive coupling, amplitude-dependent feedback and nonlinear phase resetting.

One could then explore traveling waves, multistability, bifurcations and potentially chaotic dynamics.

**The central concept is to make the sound an observable of an autonomous dynamical system**, rather than constructing it directly from conventional oscillators and modulation envelopes. SID's cyclic synchronization architecture is a minimal hardware starting point for that approach.

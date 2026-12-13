from PySide6.QtCore import QTimer
from PySide6.QtWidgets import (
    QCheckBox, QDialog, QGridLayout, QGroupBox, QLabel, QPushButton, QSpinBox,
)

from engine import read_register

VOICE = [
    ("Frequency low", "Frequency bits 7–0"),
    ("Frequency high", "Frequency bits 15–8"),
    ("Pulse low", "Pulse width bits 7–0"),
    ("Pulse high", "Low nibble sets pulse width bits 11–8"),
    ("Control", "Bits 7–0 • Noise, pulse, saw, triangle, TEST, ring mod, sync, gate"),
    ("Attack / decay", "High nibble • attack     Low nibble • decay"),
    ("Sustain / release", "High nibble • sustain     Low nibble • release"),
]
FILTER = [
    ("Cutoff low", "Bottom three bits set cutoff bits 2–0"),
    ("Cutoff high", "Cutoff bits 10–3"),
    ("Res / routing", "High nibble • resonance     Bits 3–0 • external, V3, V2, V1"),
    ("Mode / volume", "Bits 7–4 • V3 off, high pass, band pass, low pass     Low nibble • volume"),
]


class Registers(QDialog):
    def __init__(self, synth):
        super().__init__(synth)
        self.setWindowTitle("reSID-playground • Registers")
        grid = QGridLayout(self)
        grid.addWidget(QLabel("Check a register to override the synth. Values are hexadecimal. "
                              "Hover for bit assignments."), 0, 0, 1, 3)
        self.rows = []
        for i, title in enumerate(["Voice 1", "Voice 2", "Voice 3", "Filter and output"]):
            group = QGroupBox(title)
            grid.addWidget(group, 1 + i // 3, i % 3)
            form = QGridLayout(group)
            for row, (name, hint) in enumerate(VOICE if i < 3 else FILTER):
                address = len(self.rows)
                check = QCheckBox(f"${0xd400 + address:04X}   {name}")
                check.setToolTip(hint)
                value = QSpinBox()
                value.setDisplayIntegerBase(16)
                value.setRange(0, 255)
                value.setPrefix("$")
                value.setEnabled(False)
                check.toggled.connect(value.setEnabled)
                check.toggled.connect(synth.update_override_status)
                form.addWidget(check, row, 0)
                form.addWidget(value, row, 1)
                self.rows.append((check, value))

        group = QGroupBox("Live reads")
        grid.addWidget(group, 2, 1)
        form = QGridLayout(group)
        self.outputs = []
        for i, name in enumerate(["POTX", "POTY", "OSC3", "ENV3"]):
            label = QLabel()
            form.addWidget(QLabel(f"${0xd419 + i:04X}   {name}"), i, 0)
            form.addWidget(label, i, 1)
            self.outputs.append(label)
        reset = QPushButton("Clear overrides")
        reset.clicked.connect(self.clear)
        grid.addWidget(reset, 2, 2)
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.refresh)

    def clear(self):
        for check, _ in self.rows:
            check.setChecked(False)
        self.refresh()

    def apply(self, values):
        for i, (check, value) in enumerate(self.rows):
            if check.isChecked():
                values[i] = value.value()
        return values

    def refresh(self):
        for (_, value), byte in zip(self.rows, self.parent().registers()):
            if not value.isEnabled():
                value.setValue(byte)
        for i, label in enumerate(self.outputs):
            label.setText(f"${read_register(25 + i):02X}")

    def showEvent(self, event):
        self.refresh()
        self.timer.start(50)
        super().showEvent(event)

    def hideEvent(self, event):
        self.timer.stop()
        super().hideEvent(event)

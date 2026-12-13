import sys

from PySide6.QtCore import Qt, QTimer
from PySide6.QtMultimedia import QAudioFormat, QAudioSink
from PySide6.QtWidgets import (
    QApplication, QCheckBox, QComboBox, QFormLayout, QGroupBox, QHBoxLayout,
    QLabel, QPushButton, QSlider, QVBoxLayout, QWidget,
)

from engine import audio
from registers import Registers

KEYS = "AWSEDFTGYHUJK"


def choice(items, index=0):
    box = QComboBox()
    box.addItems(items)
    box.setCurrentIndex(index)
    return box


def control(form, name, maximum, initial, minimum=0):
    slider = QSlider(Qt.Horizontal)
    slider.setRange(minimum, maximum)
    label = QLabel(str(initial))
    label.setMinimumWidth(38)
    slider.valueChanged.connect(label.setNum)
    slider.setValue(initial)
    row = QHBoxLayout()
    row.addWidget(slider)
    row.addWidget(label)
    form.addRow(name, row)
    return slider


class Voice(QGroupBox):
    def __init__(self, number):
        super().__init__(f"VOICE   0{number}")
        self.setCheckable(True)
        self.setChecked(True)
        form = QFormLayout(self)
        self.wave = choice(["Triangle", "Saw", "Pulse", "Noise"], 1)
        form.addRow("Wave", self.wave)
        self.pitch = control(form, "Semitones", 24, 0, -24)
        self.width = control(form, "Pulse width", 4095, 2048)
        self.adsr = [control(form, name, 15, value) for name, value in
                     zip(["Attack", "Decay", "Sustain", "Release"], [2, 6, 10, 5])]
        self.route = QCheckBox("Send to filter")
        form.addRow(self.route)
        self.note = 60
        self.key = None

    def registers(self):
        hz = 440 * 2 ** ((self.note + self.pitch.value() - 69) / 12)
        freq = min(65535, round(hz * 2**24 / 985248))
        width = self.width.value()
        wave = 16 << self.wave.currentIndex()
        gate = self.key is not None and self.isChecked()
        a, d, s, r = (x.value() for x in self.adsr)
        return [freq & 255, freq >> 8, width & 255, width >> 8,
                wave | gate, a * 16 + d, s * 16 + r]


class Synth(QWidget):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("reSID-playground • Synthesizer")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(22, 20, 22, 20)
        layout.setSpacing(16)
        header = QHBoxLayout()
        layout.addLayout(header)
        header.addWidget(QLabel("<h2>reSID-playground &nbsp; / &nbsp; PAL</h2>"))
        header.addStretch()
        self.status = QLabel()
        header.addWidget(self.status)
        self.model = choice(["MOS 6581", "MOS 8580"])
        self.mode = choice(["Polyphonic", "Layer voices"])
        self.mode.currentIndexChanged.connect(self.silence)
        self.octave = choice([f"Octave {i}" for i in range(1, 7)], 3)
        for widget in (self.model, self.mode, self.octave):
            header.addWidget(widget)

        panels = QHBoxLayout()
        layout.addLayout(panels)
        self.voices = [Voice(i) for i in range(1, 4)]
        for voice in self.voices:
            panels.addWidget(voice)
            voice.toggled.connect(self.silence)

        mix = QHBoxLayout()
        layout.addLayout(mix)
        self.filter = choice(["Low pass", "Band pass", "High pass"])
        mix.addWidget(self.filter)
        for name, limit, value, attr in [
            ("Cutoff", 2047, 1200, "cutoff"), ("Resonance", 15, 3, "res"),
            ("Volume", 15, 10, "volume")
        ]:
            form = QFormLayout()
            mix.addLayout(form)
            setattr(self, attr, control(form, name, limit, value))

        keyboard = QHBoxLayout()
        layout.addLayout(keyboard)
        self.buttons = {}
        for key, note in zip(KEYS, "C C# D D# E F F# G G# A A# B C".split()):
            button = QPushButton(f"{note}\n\n{key}")
            button.setObjectName("sharp" if "#" in note else "natural")
            button.setMinimumHeight(90)
            button.pressed.connect(lambda k=key: self.play(k))
            button.released.connect(lambda k=key: self.release(k))
            keyboard.addWidget(button)
            self.buttons[key] = button
        for widget in self.findChildren(QWidget):
            widget.setFocusPolicy(Qt.NoFocus)
        self.setFocusPolicy(Qt.StrongFocus)
        self.editor = Registers(self)
        self.register_button = QPushButton("Registers")
        self.register_button.setFocusPolicy(Qt.NoFocus)
        self.register_button.setMinimumSize(125, 30)
        self.register_button.clicked.connect(self.editor.show)
        header.addWidget(self.register_button)
        QApplication.instance().applicationStateChanged.connect(self.silence)
        self.silence()
        fmt = QAudioFormat()
        fmt.setChannelCount(1)
        fmt.setSampleRate(48000)
        fmt.setSampleFormat(QAudioFormat.Int16)
        self.sink = QAudioSink(fmt, self)
        self.sink.setBufferSize(4096)
        self.device = self.sink.start()
        self.pending = b""
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.fill)
        self.timer.start(6)

    def silence(self, *_):
        for key in self.buttons:
            self.release(key)

    def play(self, key):
        available = [v for v in self.voices if v.isChecked()]
        if self.mode.currentIndex():
            self.silence()
        else:
            available = [v for v in available if v.key is None][:1]
        for voice in available:
            voice.key = key
            voice.note = 24 + self.octave.currentIndex() * 12 + KEYS.index(key)
        self.buttons[key].setDown(bool(available))

    def release(self, key):
        for voice in self.voices:
            if voice.key == key:
                voice.key = None
        self.buttons[key].setDown(False)

    def keyPressEvent(self, event):
        key = event.text().upper()
        if key in self.buttons and not event.isAutoRepeat():
            self.play(key)

    def keyReleaseEvent(self, event):
        key = event.text().upper()
        if key in self.buttons and not event.isAutoRepeat():
            self.release(key)

    def registers(self):
        regs = [x for voice in self.voices for x in voice.registers()]
        cutoff = self.cutoff.value()
        routes = sum(1 << i for i, v in enumerate(self.voices) if v.route.isChecked())
        return self.editor.apply(regs + [cutoff & 7, cutoff >> 3, self.res.value() * 16 + routes,
                       (16 << self.filter.currentIndex()) + self.volume.value()])

    def update_override_status(self):
        count = sum(check.isChecked() for check, _ in self.editor.rows)
        self.register_button.setText(f"Registers ({count} active)" if count else "Registers")


    def fill(self):
        if self.device is None or not self.device.isOpen():
            self.status.setText("Audio unavailable")
            self.timer.stop()
            return
        frames = min(2048, self.sink.bytesFree() // 2)
        if frames and not self.pending:
            self.pending = audio(self.model.currentIndex(), self.registers(), frames)
        if self.pending:
            count = self.device.write(self.pending)
            self.pending = self.pending[max(count, 0):]


if __name__ == "__main__":
    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    app.setStyleSheet("""
        QWidget {background:#151a23; color:#e4e9f2; font-size:13px}
        QGroupBox {border:1px solid #394352; margin-top:10px; padding:16px 8px 8px;
                   border-radius:8px; color:#67e4c2; font-weight:bold}
        QGroupBox::title {subcontrol-origin:margin; left:10px}
        QComboBox {padding:6px; background:#283141}
        QSlider::groove:horizontal {height:4px; background:#414c60}
        QSlider::handle:horizontal {width:12px; margin:-5px 0; background:#67e4c2; border-radius:5px}
        QPushButton {border-radius:5px; font-weight:bold}
        QPushButton#natural {background:#e2e8ef; color:#182030}
        QPushButton#sharp {background:#30394a}
        QPushButton#natural:pressed, QPushButton#sharp:pressed {background:#67e4c2; color:#151a23}
        QWidget:disabled {color:#798498}
    """)
    window = Synth()
    window.show()
    sys.exit(app.exec())

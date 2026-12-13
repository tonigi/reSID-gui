from array import array

from main import QApplication, Synth, audio


def test_synth():
    app = QApplication.instance() or QApplication([])
    synth = Synth()
    synth.show()
    app.processEvents()
    for key in "ADG":
        synth.play(key)
    assert [v.note for v in synth.voices] == [60, 64, 67]
    assert all(synth.registers()[i] & 1 for i in (4, 11, 18))
    synth.mode.setCurrentIndex(1)
    assert all(v.key is None for v in synth.voices)
    synth.play("A")
    assert all(v.note == 60 for v in synth.voices)
    for model in (0, 1):
        for _ in range(10):
            samples = array("h", audio(model, synth.registers(), 1024))
        assert len(samples) == 1024
        assert max(samples) - min(samples) > 500
    synth.voices[1].route.setChecked(True)
    assert synth.registers()[23] & 15 == 2
    synth.release("A")
    assert all(v.key is None for v in synth.voices)
    editor = synth.editor
    editor.show()
    original = synth.registers()
    assert len(editor.rows) == 25
    for i, (check, value) in enumerate(editor.rows):
        check.setChecked(True)
        value.setValue(255 - i)
    assert synth.registers() == list(range(255, 230, -1))
    editor.refresh()
    assert len(editor.outputs) == 4
    assert all(0 <= int(label.text()[1:], 16) <= 255 for label in editor.outputs)
    editor.clear()
    assert synth.registers() == original
    editor.close()
    synth.close()


if __name__ == "__main__":
    test_synth()

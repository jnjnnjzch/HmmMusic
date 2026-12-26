import io
import sys
from pathlib import Path
from zipfile import ZipFile

import mido
import numpy as np
import rpp
import soundfile as sf


folder = Path(__file__).resolve().parents[1] / '.work' / (sys.argv[1] if len(sys.argv) > 1 else 'local')
score = mido.MidiFile(folder / 'song.mid', charset='utf-8')
assert score.type == 1 and score.ticks_per_beat == 960
assert [t.name for t in score.tracks[1:]] == ['主旋律', '指弹贝斯 2', '木吉他', '和声', '节奏']
print('MIDI', [len(t) for t in score.tracks], score.length)
signals = {}
for ext in ('wav', 'flac', 'mp3'):
    path = folder / ('song.' + ext)
    info = sf.info(path)
    data, rate = sf.read(path, dtype='float32')
    peak = float(np.max(np.abs(data)))
    assert np.isfinite(data).all() and .40 < peak < 1
    assert rate == 44100 and data.shape[1] == 2
    bitrate = round(8 * path.stat().st_size / info.duration)
    print(ext, info.subtype, info.duration, info.frames, '峰值', peak, '比特率', bitrate)
    if ext == 'mp3':
        assert abs(bitrate - 320000) < 4000
    else:
        assert info.subtype == 'PCM_24'
    signals[ext] = data
    assert abs(info.duration - score.length - 2) < .08
assert np.max(np.abs(signals['flac'] - signals['wav'])) < .00003
with ZipFile(folder / 'song.zip') as project:
    assert project.testzip() is None
    assert len(project.namelist()) == 8
    assert project.read('乐谱.mid') == (folder / 'song.mid').read_bytes()
    doc = rpp.loads(project.read('HmmMusic.rpp').decode('utf-8'))
    print('REAPER', doc.tag, len(doc.findall('TRACK')))
    assert len(doc.findall('TRACK')) == 5
    assert doc.tag == 'REAPER_PROJECT'
    target = folder / 'reaper'
    target.mkdir(exist_ok=True)
    for name in project.namelist():
        assert Path(name).name == name and name not in ('.', '..')
        project.extract(name, target)
        if name.endswith('.wav'):
            audio, rate = sf.read(io.BytesIO(project.read(name)), dtype='float32')
            assert rate == 44100 and audio.shape == signals['wav'].shape
            print(name, audio.shape, float(np.max(np.abs(audio))))
            assert np.max(np.abs(audio)) > .01

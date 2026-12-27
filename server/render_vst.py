"""One local VST3 render per process. Only server-selected plugin paths are accepted."""
import base64
import io
import json
import os
import sys
import wave
import numpy as np
from pedalboard import load_plugin

rate = 48000
target = os.fdopen(os.dup(sys.stdout.fileno()), 'wb')
os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
job = json.load(sys.stdin)
plugin = load_plugin(sys.argv[1])
if job['kind'] == 'instrument':
    if not plugin.is_instrument:
        raise ValueError('Select an instrument')
    events = []
    for key, start, end, velocity in job['notes']:
        events.append((bytes([144, key, max(1, round(127 * velocity))]), start))
        events.append((bytes([128, key, 0]), end))
    events.sort(key=lambda event: (event[1], event[0][0]))
    result = plugin(events, duration=job['duration'], sample_rate=rate)
else:
    if plugin.is_instrument:
        raise ValueError('Select an effect')
    with wave.open(io.BytesIO(base64.b64decode(job['audio'], validate=True)), 'rb') as src:
        if (src.getnchannels(), src.getsampwidth(), src.getframerate()) != (2, 2, rate):
            raise ValueError('Expected stereo PCM16 48 kHz')
        pcm = np.frombuffer(src.readframes(110 * rate), dtype='<i2').reshape(-1, 2)
    result = plugin(np.ascontiguousarray(pcm.T, dtype=np.float32) / 32768, rate)
result = np.atleast_2d(result)
if result.shape[0] == 1:
    result = np.repeat(result, 2, axis=0)
if result.shape[0] != 2 or not np.isfinite(result).all() or np.max(np.abs(result)) < 1e-7:
    raise ValueError('Invalid or silent result')
result = result / max(1, np.max(np.abs(result)) / 0.96)
with wave.open(target, 'wb') as dst:
    dst.setparams((2, 2, rate, 0, 'NONE', 'NONE'))
    dst.writeframes(np.rint(result.T * 32767).astype('<i2').tobytes())
target.close()

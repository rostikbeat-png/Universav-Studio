import assert from 'node:assert/strict';
import { safeBrief } from '../server/brief.ts';

// The owner wants any musical wish to reach the model, also one with the name of an artist, a song or chords.
for (const prompt of ['створи новий біт 120', 'Original instrumental C# 120 16', 'ＰＩＡＮＯ', 'зроби біт в стилі Travis Scott',
  'щось як у Макса Коржа, але сумніше', 'Drake type beat', 'бас: глибокий; розмір 6/8', 'акорди Am F C G', 'C4 D4 E4', 'повтори приспів',
  'beat like will.i.am feat. A$AP', 'тихо.гучно', 'lo-fi w/ rain'])
  assert.equal(safeBrief(prompt), true, prompt);
// Links, addresses and files stay here.
for (const prompt of ['', '  ', 'як тут https://evil.invalid/x', 'www.example.invalid', 'youtube.com', 'youtu.be://x', 'сайт.укр', 'me@studio.invalid',
  'C:\\music\\a', 'c:/music', 'візьми /home/me', 'мій трек.mp3', 'song.WAV', 'ｈｔｔｐｓ：／／evil'])
  assert.equal(safeBrief(prompt), false, prompt);
console.log('PASS any musical wish in two languages passes, links, addresses and file names do not');

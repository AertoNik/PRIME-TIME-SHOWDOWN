// Beta 2.8 — `node scripts/music-loudness.mjs public/audio/music/<track>.mp3 [...]`: the two loudness numbers a track
// needs in src/config/music.config.ts (`lufs` and `phone`), measured the way every track there was measured.
//
// ITU-R BS.1770-4 integrated loudness: the MP3 is decoded at 48 kHz (macOS `afconvert`, float), K-weighted with the
// standard's own 48 kHz coefficients, cut into 400 ms blocks with 75 % overlap, gated at −70 LUFS absolute and −10 LU
// relative. `phone`: the same after a 2nd-order 250 Hz high-pass (Butterworth) — a phone speaker. Checked on the
// tracks already in the game: it gives neon_newsroom −11.52 / −13.29, haunted_arena −12.43 / −15.08 and winter_arena
// −11.22 / −12.68 against the stored −11.51 / −13.28, −12.42 / −15.07 and −11.22 / −12.68 (0.01 LU).
// A local tool for the developer (macOS); the game and the checks never run it.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const FS = 48000;
const SHELF = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285],
  [1, -1.69065929318241, 0.73248077421585],
];
const HIGHPASS = [
  [1, -2, 1],
  [1, -1.99004745483398, 0.99007225036621],
];

function phoneFilter() {
  const w0 = (2 * Math.PI * 250) / FS;
  const al = Math.sin(w0) / (2 * Math.SQRT1_2);
  const c = Math.cos(w0);
  return [
    [(1 + c) / 2, -(1 + c), (1 + c) / 2],
    [1 + al, -2 * c, 1 - al],
  ];
}

function biquad(s, [b, a]) {
  const y = new Float64Array(s.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < s.length; i++) {
    const v = (b[0] * s[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2) / a[0];
    x2 = x1;
    x1 = s[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

function readWav(file) {
  const buf = readFileSync(file);
  let off = 12;
  let ch = 2;
  let data = null;
  while (off < buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') ch = buf.readUInt16LE(off + 10);
    if (id === 'data') data = { off: off + 8, size };
    off += 8 + size + (size & 1);
  }
  const n = Math.floor(data.size / 4 / ch);
  const x = Array.from({ length: ch }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) x[c][i] = buf.readFloatLE(data.off + (i * ch + c) * 4);
  return x;
}

function integrated(channels, phone) {
  const y = channels.map((s) => biquad(biquad(phone ? biquad(s, phoneFilter()) : s, SHELF), HIGHPASS));
  const n = y[0].length;
  const block = Math.round(0.4 * FS);
  const step = Math.round(0.1 * FS);
  const z = [];
  for (let s0 = 0; s0 + block <= n; s0 += step) {
    let e = 0;
    for (const yc of y) {
      let m = 0;
      for (let i = s0; i < s0 + block; i++) m += yc[i] * yc[i];
      e += m / block;
    }
    z.push(e);
  }
  const L = (e) => -0.691 + 10 * Math.log10(e);
  const mean = (a) => a.reduce((t, e) => t + e, 0) / a.length;
  const abs = z.filter((e) => L(e) > -70);
  const rel = L(mean(abs)) - 10;
  return L(mean(abs.filter((e) => L(e) > rel)));
}

const files = process.argv.slice(2);
if (!files.length) {
  console.log('usage: node scripts/music-loudness.mjs <track.mp3> [...]');
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), 'lufs-'));
try {
  for (const f of files) {
    const wav = join(dir, basename(f) + '.wav');
    execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEF32@${FS}`, f, wav]);
    const x = readWav(wav);
    console.log(`${basename(f)}  lufs ${integrated(x, false).toFixed(2)}  phone ${integrated(x, true).toFixed(2)}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

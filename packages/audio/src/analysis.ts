/**
 * 録音したサンプルの解析（依存なしの純粋関数）。
 *  - prepareSamples：無音の切り詰め、正規化、端のフェード
 *  - detectPitch：YIN の差分関数による基本周波数の推定（周期的でなければ null ＝ 打楽器的）
 *  - fft / analyzePartials：部分音（ピーク）の周波数比と振幅 → 自分の音の「音色」
 */

export function prepareSamples(input: Float32Array, sr: number, opts: { maxSeconds?: number; thresholdDb?: number } = {}): Float32Array {
  const maxLen = Math.floor((opts.maxSeconds ?? 6) * sr);
  const thr = 10 ** ((opts.thresholdDb ?? -42) / 20);
  let peak = 0;
  for (const x of input) peak = Math.max(peak, Math.abs(x));
  if (peak === 0) return new Float32Array(0);
  const rel = thr * peak;
  let start = 0;
  while (start < input.length && Math.abs(input[start]!) < rel) start++;
  let end = input.length - 1;
  while (end > start && Math.abs(input[end]!) < rel) end--;
  start = Math.max(0, start - Math.floor(0.004 * sr)); // 立ち上がりの直前から
  const len = Math.min(maxLen, end - start + 1);
  const out = new Float32Array(len);
  const g = 0.9 / peak;
  for (let i = 0; i < len; i++) out[i] = input[start + i]! * g;
  const fadeIn = Math.min(len, Math.floor(0.002 * sr));
  const fadeOut = Math.min(len, Math.floor(0.01 * sr));
  for (let i = 0; i < fadeIn; i++) out[i]! *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) out[len - 1 - i]! *= i / fadeOut;
  return out;
}

/** 最も音量の大きい位置を中心に、長さ n の窓を切り出す */
function loudestWindow(x: Float32Array, n: number): Float32Array {
  if (x.length <= n) return x;
  const hop = Math.max(1, Math.floor(n / 4));
  let best = 0;
  let bestE = -1;
  for (let s = 0; s + n <= x.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + n; i += 4) e += x[i]! * x[i]!;
    if (e > bestE) [best, bestE] = [s, e];
  }
  return x.subarray(best, best + n);
}

/**
 * YIN による基本周波数推定。clarity（1 − 正規化差分の最小値）が低ければ null。
 */
export function detectPitch(x: Float32Array, sr: number, fmin = 50, fmax = 1500): { f0: number; clarity: number } | null {
  const W = Math.min(4096, x.length);
  if (W < 256) return null;
  const buf = loudestWindow(x, W);
  const tauMax = Math.min(Math.floor(sr / fmin), Math.floor(W / 2));
  const tauMin = Math.max(2, Math.floor(sr / fmax));
  const d = new Float64Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let i = 0; i < W - tauMax; i++) {
      const diff = buf[i]! - buf[i + tau]!;
      s += diff * diff;
    }
    d[tau] = s;
  }
  // 累積平均で正規化
  const cmnd = new Float64Array(tauMax + 1);
  cmnd[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    run += d[tau]!;
    cmnd[tau] = run > 0 ? (d[tau]! * tau) / run : 1;
  }
  let tauBest = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (cmnd[tau]! < 0.15) {
      while (tau + 1 <= tauMax && cmnd[tau + 1]! < cmnd[tau]!) tau++;
      tauBest = tau;
      break;
    }
  }
  if (tauBest < 0) {
    let m = Infinity;
    for (let tau = tauMin; tau <= tauMax; tau++)
      if (cmnd[tau]! < m) {
        m = cmnd[tau]!;
        tauBest = tau;
      }
  }
  const clarity = 1 - cmnd[tauBest]!;
  if (clarity < 0.75) return null;
  // 放物線補間
  const a = cmnd[tauBest - 1] ?? cmnd[tauBest]!;
  const b = cmnd[tauBest]!;
  const c = cmnd[tauBest + 1] ?? cmnd[tauBest]!;
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return { f0: sr / (tauBest + shift), clarity };
}

/** 実数入力の FFT（長さは 2 のべき）。振幅スペクトル（0..N/2）を返す */
export function magnitudeSpectrum(x: Float32Array): Float64Array {
  const N = x.length;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = x[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))); // Hann 窓
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k]!;
        const ai = im[i + k]!;
        const br = re[i + k + len / 2]! * cr - im[i + k + len / 2]! * ci;
        const bi = re[i + k + len / 2]! * ci + im[i + k + len / 2]! * cr;
        re[i + k] = ar + br;
        im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br;
        im[i + k + len / 2] = ai - bi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
  const mag = new Float64Array(N / 2 + 1);
  for (let i = 0; i <= N / 2; i++) mag[i] = Math.hypot(re[i]!, im[i]!);
  return mag;
}

export interface MeasuredPartial {
  ratio: number;
  amp: number;
}

/**
 * 部分音（スペクトルのピーク）を基本周波数に対する比として求める（大きい順に最大 count 個 → 比の昇順）。
 * f0 が無いとき（打楽器的）は最も強いピークを基準 1 とする。
 */
export function analyzePartials(x: Float32Array, sr: number, f0: number | null, count = 8): { base: number; partials: MeasuredPartial[] } {
  const N = 8192;
  const win = new Float32Array(N);
  win.set(loudestWindow(x, Math.min(N, x.length)));
  const mag = magnitudeSpectrum(win);
  const binHz = sr / N;
  const peaks: { f: number; a: number }[] = [];
  for (let i = 2; i < mag.length - 2; i++) {
    const m = mag[i]!;
    if (m > mag[i - 1]! && m >= mag[i + 1]! && m > mag[i - 2]! && m >= mag[i + 2]!) {
      // 放物線補間で周波数を精密化
      const a = mag[i - 1]!;
      const c = mag[i + 1]!;
      const den = a - 2 * m + c;
      const shift = den !== 0 ? (0.5 * (a - c)) / den : 0;
      peaks.push({ f: (i + shift) * binHz, a: m });
    }
  }
  peaks.sort((p, q) => q.a - p.a);
  // 音程があるときは基本周波数より下の雑音のピークを捨てる
  const floor = f0 ? f0 * 0.95 : 30;
  const top = peaks.filter((p) => p.f > floor && p.f < sr * 0.45).slice(0, count * 3);
  const base = f0 ?? top[0]?.f ?? 440;
  const maxA = top[0]?.a ?? 1;
  // 近すぎるピークをまとめる（比で 3% 以内は同じ部分音）
  const picked: { f: number; a: number }[] = [];
  for (const p of top) {
    if (p.a < maxA * 0.02) continue;
    if (picked.some((q) => Math.abs(Math.log(p.f / q.f)) < 0.03)) continue;
    picked.push(p);
    if (picked.length >= count) break;
  }
  const partials = picked.map((p) => ({ ratio: p.f / base, amp: p.a / maxA })).sort((a, b) => a.ratio - b.ratio);
  return { base, partials };
}

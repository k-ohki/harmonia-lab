//! ドラムとベースの音を 1 回だけ合成してバッファに書く（再生はサンプルとして行う）。
//! packages/audio/src/drums.ts と同じ式。
//!
//! - キック：周波数が指数的に下がる正弦波（ピッチ・スイープ）＋短いクリック
//! - スネア：2 つの正弦波（胴鳴り）＋高域を通したノイズ
//! - クラップ：ノイズの短いバースト 3 回＋残響的な尾
//! - ハイハット：6 個の矩形波を非整数比で重ねて高域を通す（TR-808 方式）。部分音が非整数比＝金属音
//! - パーカッション：音程が少し下がる正弦波
//! - ベース：ノコギリ波＋サブ（正弦）を一次ローパスに通す。基準 55 Hz（A1）で作り、再生速度で音程を変える

pub const KICK: u32 = 0;
pub const SNARE: u32 = 1;
pub const CLAP: u32 = 2;
pub const HAT_CLOSED: u32 = 3;
pub const HAT_OPEN: u32 = 4;
pub const PERC: u32 = 5;
pub const BASS: u32 = 6;

/// TR-808 のハイハット／シンバルに使われる 6 つの矩形波の周波数（Hz）
pub const HAT_FREQS: [f64; 6] = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];

pub const BASS_REF_HZ: f64 = 55.0;

struct Noise(u32);
impl Noise {
    fn next(&mut self) -> f64 {
        // xorshift32 → [-1, 1)
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        (x as f64 / u32::MAX as f64) * 2.0 - 1.0
    }
}

struct OnePole {
    a: f64,
    y: f64,
}
impl OnePole {
    fn lowpass(cut: f64, sr: f64) -> Self {
        Self { a: (-std::f64::consts::TAU * cut / sr).exp(), y: 0.0 }
    }
    fn lp(&mut self, x: f64) -> f64 {
        self.y = x + (self.y - x) * self.a;
        self.y
    }
    fn hp(&mut self, x: f64) -> f64 {
        x - self.lp(x)
    }
}

/// 種類 kind の音を out に書く。p1, p2 は種類ごとの調整値（0 なら既定）
pub fn render(kind: u32, sr: f64, out: &mut [f32], p1: f64, p2: f64) {
    let tau = std::f64::consts::TAU;
    let mut noise = Noise(0x9e37_79b9 ^ (kind + 1).wrapping_mul(2_654_435_761));
    let n = out.len();
    match kind {
        KICK => {
            let base = if p1 > 0.0 { p1 } else { 48.0 };
            let decay = if p2 > 0.0 { p2 } else { 0.45 };
            let mut ph = 0.0;
            for (i, o) in out.iter_mut().enumerate() {
                let t = i as f64 / sr;
                let f = base + (base * 3.2 - base) * (-t / 0.035).exp();
                ph += tau * f / sr;
                let click = if t < 0.002 { noise.next() * (1.0 - t / 0.002) * 0.4 } else { 0.0 };
                *o = ((ph.sin() * (-t / decay).exp() + click) * 0.95) as f32;
            }
        }
        SNARE => {
            let mut hp = OnePole::lowpass(1800.0, sr);
            let mut ph1 = 0.0;
            let mut ph2 = 0.0;
            for (i, o) in out.iter_mut().enumerate() {
                let t = i as f64 / sr;
                ph1 += tau * 185.0 / sr;
                ph2 += tau * 330.0 / sr;
                let body = (ph1.sin() * 0.6 + ph2.sin() * 0.4) * (-t / 0.07).exp();
                let nz = hp.hp(noise.next()) * (-t / 0.16).exp();
                *o = ((body * 0.55 + nz * 0.8) * 0.9).clamp(-1.0, 1.0) as f32;
            }
        }
        CLAP => {
            let mut hp = OnePole::lowpass(900.0, sr);
            let mut lp = OnePole::lowpass(5000.0, sr);
            for (i, o) in out.iter_mut().enumerate() {
                let t = i as f64 / sr;
                let mut env = 0.0;
                for k in 0..3 {
                    let tk = t - k as f64 * 0.011;
                    if tk >= 0.0 {
                        env += (-tk / 0.006).exp() * if k == 2 { 1.0 } else { 0.7 };
                    }
                }
                if t > 0.022 {
                    env += 0.5 * (-(t - 0.022) / 0.13).exp();
                }
                *o = (lp.lp(hp.hp(noise.next())) * env * 1.4).clamp(-1.0, 1.0) as f32;
            }
        }
        HAT_CLOSED | HAT_OPEN => {
            let decay = if kind == HAT_CLOSED { 0.045 } else { 0.32 };
            let mut hp1 = OnePole::lowpass(6000.0, sr);
            let mut hp2 = OnePole::lowpass(6000.0, sr);
            let mut phases = [0.0f64; 6];
            for (i, o) in out.iter_mut().enumerate() {
                let t = i as f64 / sr;
                let mut s = 0.0;
                for (k, f) in HAT_FREQS.iter().enumerate() {
                    phases[k] = (phases[k] + f * 4.0 / sr) % 1.0; // 2 オクターブ上で金属感を出す
                    s += if phases[k] < 0.5 { 1.0 } else { -1.0 };
                }
                let y = hp2.hp(hp1.hp(s / 6.0));
                *o = (y * (-t / decay).exp() * 1.6).clamp(-1.0, 1.0) as f32;
            }
        }
        PERC => {
            let f0 = if p1 > 0.0 { p1 } else { 420.0 };
            let mut ph = 0.0;
            for (i, o) in out.iter_mut().enumerate() {
                let t = i as f64 / sr;
                let f = f0 * (1.0 + 0.5 * (-t / 0.01).exp());
                ph += tau * f / sr;
                *o = (ph.sin() * (-t / 0.09).exp() * 0.8) as f32;
            }
        }
        BASS => {
            let cut = if p1 > 0.0 { p1 } else { 900.0 };
            let mut lp1 = OnePole::lowpass(cut, sr);
            let mut lp2 = OnePole::lowpass(cut, sr);
            let mut ph = 0.0f64;
            for (i, o) in out.iter_mut().enumerate() {
                let t = i as f64 / sr;
                ph = (ph + BASS_REF_HZ / sr) % 1.0;
                let saw = 2.0 * ph - 1.0;
                let sub = (tau * ph).sin();
                let attack = (t / 0.004).min(1.0);
                let y = lp2.lp(lp1.lp(saw * 0.6 + sub * 0.7));
                *o = (y * attack * (-t / 1.6).exp() * 1.1).clamp(-1.0, 1.0) as f32;
            }
        }
        _ => {
            for o in out.iter_mut() {
                *o = 0.0;
            }
        }
    }
    // 終端のクリックを防ぐ 3ms のフェードアウト
    let fade = ((0.003 * sr) as usize).min(n);
    for k in 0..fade {
        out[n - 1 - k] *= k as f32 / fade as f32;
    }
}

/// 種類ごとの既定の長さ（秒）
pub fn default_length(kind: u32) -> f64 {
    match kind {
        KICK => 0.9,
        SNARE => 0.45,
        CLAP => 0.5,
        HAT_CLOSED => 0.15,
        HAT_OPEN => 0.9,
        PERC => 0.35,
        BASS => 2.0,
        _ => 0.1,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rendered(kind: u32) -> Vec<f32> {
        let sr = 48000.0;
        let mut v = vec![0.0f32; (default_length(kind) * sr) as usize];
        render(kind, sr, &mut v, 0.0, 0.0);
        v
    }

    #[test]
    fn all_kinds_are_bounded_and_not_silent() {
        for k in 0..=6 {
            let v = rendered(k);
            assert!(v.iter().all(|x| x.is_finite() && x.abs() <= 1.0), "kind {k}");
            let e: f32 = v.iter().map(|x| x * x).sum();
            assert!(e > 1.0, "kind {k} energy {e}");
        }
    }

    #[test]
    fn kick_decays_and_ends_silent() {
        let v = rendered(KICK);
        let head: f32 = v[..4800].iter().map(|x| x * x).sum();
        let tail: f32 = v[v.len() - 4800..].iter().map(|x| x * x).sum();
        assert!(head > 20.0 * tail);
        assert_eq!(*v.last().unwrap(), 0.0);
    }

    #[test]
    fn open_hat_is_longer_than_closed() {
        let energy_after = |v: &[f32], from: usize| v[from..].iter().map(|x| x * x).sum::<f32>();
        let c = rendered(HAT_CLOSED);
        let o = rendered(HAT_OPEN);
        assert!(energy_after(&o, 4800) > 10.0 * energy_after(&c, 4800.min(c.len() - 1)));
    }

    #[test]
    fn deterministic() {
        assert_eq!(rendered(SNARE), rendered(SNARE));
    }
}

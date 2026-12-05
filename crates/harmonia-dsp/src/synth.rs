//! 加算合成器（packages/audio/src/synth.worklet.ts の JS 版と同じ挙動）。
//!
//! - 部分音は任意の比（整数倍でなくてよい）。鉄琴の 1 : 2.757 : 5.404 : 8.933 など。
//! - 打鍵（strike）で各部分音の包絡を 1 に戻し、減衰モードでは部分音ごとの時定数で指数減衰する。
//! - 歪み（tanh）は使わず、正規化と簡単なピークリミッターで音量を抑える。

pub const MAX_VOICES: usize = 8;
pub const MAX_PARTIALS: usize = 16;

#[derive(Clone, Copy, Debug)]
struct PartialSpec {
    ratio: f64,
    amp: f64,
    /// 1 サンプルあたりの減衰係数 e^{−1/(τ·sr)}
    decay_coef: f64,
}

#[derive(Clone, Copy, Debug)]
struct Voice {
    freq: f64,
    target_freq: f64,
    gain: f64,
    target_gain: f64,
    active: bool,
    phases: [f64; MAX_PARTIALS],
    env: [f64; MAX_PARTIALS],
}

impl Default for Voice {
    fn default() -> Self {
        Self {
            freq: 440.0,
            target_freq: 440.0,
            gain: 0.0,
            target_gain: 0.0,
            active: false,
            phases: [0.0; MAX_PARTIALS],
            env: [1.0; MAX_PARTIALS],
        }
    }
}

pub struct Synth {
    sr: f64,
    voices: [Voice; MAX_VOICES],
    partials: Vec<PartialSpec>,
    glide_coef: f64,
    gain_coef: f64,
    decaying: bool,
    vib_rate: f64,
    vib_depth_cents: f64,
    vib_phase: f64,
    norm: f64,
    limiter: f64,
    limiter_release: f64,
    buf: Vec<f32>,
}

impl Synth {
    pub fn new(sample_rate: f32) -> Self {
        let sr = sample_rate as f64;
        let mut s = Self {
            sr,
            voices: [Voice::default(); MAX_VOICES],
            partials: Vec::new(),
            glide_coef: 0.0,
            gain_coef: 0.0,
            decaying: false,
            vib_rate: 0.0,
            vib_depth_cents: 0.0,
            vib_phase: 0.0,
            norm: 1.0,
            limiter: 1.0,
            limiter_release: (-1.0 / (0.25 * sr)).exp(),
            buf: vec![0.0; 128],
        };
        // 既定：整数倍音 8 本（倍音列）
        s.set_partial_count(8);
        for n in 0..8 {
            s.set_partial(n, (n + 1) as f32, 0.88f32.powi(n as i32), 1.8 / (1.0 + 0.25 * n as f32));
        }
        s
    }

    fn coef(&self, seconds: f32) -> f64 {
        let tau = (seconds as f64 / 4.0).max(1e-4);
        (-1.0 / (tau * self.sr)).exp()
    }

    pub fn set_partial_count(&mut self, n: usize) {
        let n = n.clamp(1, MAX_PARTIALS);
        self.partials.resize(n, PartialSpec { ratio: 1.0, amp: 0.0, decay_coef: 1.0 });
        self.update_norm();
    }

    /// 部分音 i（比・振幅・減衰の時定数〔秒〕。0 以下なら減衰しない）
    pub fn set_partial(&mut self, i: usize, ratio: f32, amp: f32, decay: f32) {
        if i >= self.partials.len() {
            return;
        }
        let decay_coef = if decay > 0.0 { (-1.0 / (decay as f64 * self.sr)).exp() } else { 1.0 };
        self.partials[i] = PartialSpec { ratio: ratio as f64, amp: amp as f64, decay_coef };
        self.update_norm();
    }

    fn update_norm(&mut self) {
        let sum: f64 = self.partials.iter().map(|p| p.amp.abs()).sum();
        self.norm = if sum > 0.0 { 1.0 / sum } else { 1.0 };
    }

    pub fn set_vibrato(&mut self, rate_hz: f32, depth_cents: f32) {
        self.vib_rate = rate_hz as f64;
        self.vib_depth_cents = depth_cents as f64;
    }

    /// 減衰モード（打鍵）か持続モードか
    pub fn set_decaying(&mut self, on: bool) {
        self.decaying = on;
        if !on {
            for v in self.voices.iter_mut() {
                v.env = [1.0; MAX_PARTIALS];
            }
        }
    }

    pub fn set_times(&mut self, glide: f32, attack_or_release: f32) {
        self.glide_coef = self.coef(glide);
        self.gain_coef = self.coef(attack_or_release);
    }

    pub fn set_voice(&mut self, i: usize, freq: f32, gain: f32, snap: bool) {
        if i >= MAX_VOICES {
            return;
        }
        let v = &mut self.voices[i];
        if snap || !v.active || v.gain < 1e-4 {
            v.freq = freq as f64;
        }
        v.target_freq = freq as f64;
        v.target_gain = gain as f64;
        if gain > 0.0 {
            v.active = true;
        }
    }

    /// 打鍵：声部 i の包絡を 1 に戻し、周波数を即座に合わせる
    pub fn strike(&mut self, i: usize) {
        if i >= MAX_VOICES {
            return;
        }
        let v = &mut self.voices[i];
        v.env = [1.0; MAX_PARTIALS];
        v.freq = v.target_freq;
        v.active = v.target_gain > 0.0;
    }

    pub fn process(&mut self, n: usize) -> &[f32] {
        if self.buf.len() < n {
            self.buf.resize(n, 0.0);
        }
        let two_pi = std::f64::consts::TAU;
        let nyq = self.sr * 0.45;
        let out_gain = self.norm * 0.32;
        for i in 0..n {
            // ビブラート（全声部共通、セント単位の周波数変調）
            let vib = if self.vib_rate > 0.0 {
                self.vib_phase += self.vib_rate / self.sr;
                if self.vib_phase >= 1.0 {
                    self.vib_phase -= 1.0;
                }
                (2f64).powf(self.vib_depth_cents / 1200.0 * (two_pi * self.vib_phase).sin())
            } else {
                1.0
            };
            let mut s = 0.0f64;
            for v in self.voices.iter_mut() {
                if !v.active {
                    continue;
                }
                v.freq = v.target_freq + (v.freq - v.target_freq) * self.glide_coef;
                v.gain = v.target_gain + (v.gain - v.target_gain) * self.gain_coef;
                if v.gain < 1e-5 && v.target_gain == 0.0 {
                    v.active = false;
                    v.gain = 0.0;
                    continue;
                }
                let f = v.freq * vib;
                let mut vs = 0.0;
                let mut alive = false;
                for (k, p) in self.partials.iter().enumerate() {
                    let fk = f * p.ratio;
                    if fk > nyq {
                        continue;
                    }
                    let ph = &mut v.phases[k];
                    *ph += two_pi * fk / self.sr;
                    if *ph > two_pi {
                        *ph -= two_pi;
                    }
                    let e = v.env[k];
                    vs += p.amp * e * ph.sin();
                    if self.decaying {
                        v.env[k] = e * p.decay_coef;
                    }
                    if v.env[k] > 1e-4 {
                        alive = true;
                    }
                }
                if !alive {
                    v.active = false;
                    continue;
                }
                s += vs * v.gain;
            }
            let x = s * out_gain;
            // ピークリミッター（即時に下げ、0.25 秒で戻す）
            let peak = x.abs() * self.limiter;
            if peak > 0.95 {
                self.limiter = 0.95 / x.abs();
            } else {
                self.limiter = 1.0 + (self.limiter - 1.0) * self.limiter_release;
            }
            self.buf[i] = (x * self.limiter) as f32;
        }
        &self.buf[..n]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(s: &mut Synth, blocks: usize) -> Vec<f32> {
        let mut all = Vec::new();
        for _ in 0..blocks {
            all.extend_from_slice(s.process(128));
        }
        all
    }

    #[test]
    fn silent_by_default() {
        let mut s = Synth::new(48000.0);
        assert!(s.process(128).iter().all(|&x| x == 0.0));
    }

    #[test]
    fn pure_tone_at_expected_frequency() {
        let sr = 48000.0;
        let mut s = Synth::new(sr);
        s.set_partial_count(1);
        s.set_partial(0, 1.0, 1.0, 0.0);
        s.set_times(0.0, 0.001);
        s.set_voice(0, 1000.0, 1.0, true);
        let all = run(&mut s, 100);
        assert!(all.iter().all(|x| x.abs() <= 1.0));
        let tail = &all[all.len() / 2..];
        let crossings = tail.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count();
        let f = crossings as f64 / (tail.len() as f64 / sr as f64);
        assert!((f - 1000.0).abs() < 15.0, "estimated {f}");
    }

    #[test]
    fn strike_decays_to_silence() {
        let mut s = Synth::new(48000.0);
        s.set_partial_count(1);
        s.set_partial(0, 1.0, 1.0, 0.05); // τ = 50ms
        s.set_decaying(true);
        s.set_times(0.0, 0.002);
        s.set_voice(0, 440.0, 1.0, true);
        s.strike(0);
        let early: f32 = run(&mut s, 10).iter().map(|x| x * x).sum();
        let late: f32 = run(&mut s, 400).iter().skip(128 * 380).map(|x| x * x).sum();
        assert!(early > 0.1);
        assert!(late < 1e-6, "late energy {late}");
    }

    #[test]
    fn sustain_does_not_decay() {
        let mut s = Synth::new(48000.0);
        s.set_partial_count(1);
        s.set_partial(0, 1.0, 1.0, 0.05);
        s.set_decaying(false);
        s.set_times(0.0, 0.002);
        s.set_voice(0, 440.0, 1.0, true);
        let late: f32 = run(&mut s, 400).iter().skip(128 * 380).map(|x| x * x).sum();
        assert!(late > 1.0);
    }

    #[test]
    fn limiter_keeps_output_bounded_with_many_voices() {
        let mut s = Synth::new(48000.0);
        s.set_times(0.0, 0.001);
        for i in 0..MAX_VOICES {
            s.set_voice(i, 110.0 * (1.0 + i as f32 * 0.001), 1.0, true);
        }
        assert!(run(&mut s, 200).iter().all(|x| x.abs() <= 1.0));
    }

    #[test]
    fn inharmonic_partials_are_present() {
        // 鉄琴の第 2 部分音（2.7565 倍）のエネルギーが含まれることを、相関で確認
        let sr = 48000.0f64;
        let mut s = Synth::new(sr as f32);
        s.set_partial_count(2);
        s.set_partial(0, 1.0, 1.0, 0.0);
        s.set_partial(1, 2.7565, 1.0, 0.0);
        s.set_times(0.0, 0.001);
        s.set_voice(0, 200.0, 1.0, true);
        let x = run(&mut s, 200);
        let corr = |f: f64| {
            let (mut c, mut d) = (0.0, 0.0);
            for (i, &v) in x.iter().enumerate().skip(4800) {
                let t = i as f64 / sr;
                c += v as f64 * (std::f64::consts::TAU * f * t).cos();
                d += v as f64 * (std::f64::consts::TAU * f * t).sin();
            }
            (c * c + d * d).sqrt()
        };
        let strong = corr(200.0 * 2.7565);
        let absent = corr(200.0 * 3.0);
        assert!(strong > 20.0 * absent, "strong {strong} absent {absent}");
    }
}

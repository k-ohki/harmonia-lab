//! 加算合成器（packages/audio/src/synth.worklet.ts の JS 版と同じ挙動）。

pub const MAX_VOICES: usize = 8;

#[derive(Clone, Copy, Debug)]
struct Voice {
    phase: f64,
    freq: f64,
    target_freq: f64,
    gain: f64,
    target_gain: f64,
    active: bool,
}

impl Default for Voice {
    fn default() -> Self {
        Self { phase: 0.0, freq: 440.0, target_freq: 440.0, gain: 0.0, target_gain: 0.0, active: false }
    }
}

pub struct Synth {
    sr: f64,
    voices: [Voice; MAX_VOICES],
    glide_coef: f64,
    gain_coef: f64,
    harmonics: usize,
    rolloff: f64,
    norm: f64,
    buf: Vec<f32>,
}

impl Synth {
    pub fn new(sample_rate: f32) -> Self {
        let mut s = Self {
            sr: sample_rate as f64,
            voices: [Voice::default(); MAX_VOICES],
            glide_coef: 0.0,
            gain_coef: 0.0,
            harmonics: 8,
            rolloff: 0.88,
            norm: 1.0,
            buf: vec![0.0; 128],
        };
        s.configure(8, 0.88);
        s
    }

    pub fn configure(&mut self, harmonics: usize, rolloff: f32) {
        self.harmonics = harmonics.clamp(1, 32);
        self.rolloff = rolloff as f64;
        let mut sum = 0.0;
        for n in 0..self.harmonics {
            sum += self.rolloff.powi(n as i32);
        }
        self.norm = 1.0 / sum;
    }

    fn coef(&self, seconds: f32) -> f64 {
        let tau = (seconds as f64 / 4.0).max(1e-4);
        (-1.0 / (tau * self.sr)).exp()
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

    pub fn process(&mut self, n: usize) -> &[f32] {
        if self.buf.len() < n {
            self.buf.resize(n, 0.0);
        }
        let two_pi = std::f64::consts::TAU;
        let nyq = self.sr * 0.45;
        let voice_norm = self.norm * 0.22;
        for i in 0..n {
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
                v.phase += two_pi * v.freq / self.sr;
                if v.phase > two_pi {
                    v.phase -= two_pi;
                }
                // チェビシェフ漸化式で sin(nφ)
                let s1 = v.phase.sin();
                let c2 = 2.0 * v.phase.cos();
                let mut prev = 0.0; // sin(0φ)
                let mut cur = s1; // sin(1φ)
                let mut a = 1.0;
                let mut vs = 0.0;
                for h in 1..=self.harmonics {
                    if v.freq * h as f64 > nyq {
                        break;
                    }
                    vs += a * cur;
                    a *= self.rolloff;
                    let next = c2 * cur - prev;
                    prev = cur;
                    cur = next;
                }
                s += vs * v.gain;
            }
            let y = (s * voice_norm * 1.4).tanh() / 1.4;
            self.buf[i] = y as f32;
        }
        &self.buf[..n]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silent_by_default() {
        let mut s = Synth::new(48000.0);
        assert!(s.process(128).iter().all(|&x| x == 0.0));
    }

    #[test]
    fn produces_bounded_signal_at_expected_frequency() {
        let sr = 48000.0;
        let mut s = Synth::new(sr);
        s.configure(1, 0.88); // 純音
        s.set_times(0.0, 0.001);
        s.set_voice(0, 1000.0, 1.0, true);
        let mut all = Vec::new();
        for _ in 0..100 {
            all.extend_from_slice(s.process(128));
        }
        assert!(all.iter().all(|x| x.abs() <= 1.0));
        // ゼロ交差数から周波数を推定（後半で）
        let tail = &all[all.len() / 2..];
        let crossings = tail.windows(2).filter(|w| w[0] <= 0.0 && w[1] > 0.0).count();
        let secs = tail.len() as f64 / sr as f64;
        let f = crossings as f64 / secs;
        assert!((f - 1000.0).abs() < 15.0, "estimated {f}");
    }

    #[test]
    fn chebyshev_matches_direct_sin() {
        let phi: f64 = 0.7;
        let c2 = 2.0 * phi.cos();
        let (mut prev, mut cur) = (0.0, phi.sin());
        for n in 1..=12 {
            assert!((cur - (n as f64 * phi).sin()).abs() < 1e-12);
            let next = c2 * cur - prev;
            prev = cur;
            cur = next;
        }
    }

    #[test]
    fn release_goes_silent() {
        let mut s = Synth::new(48000.0);
        s.set_times(0.0, 0.01);
        s.set_voice(0, 440.0, 1.0, true);
        for _ in 0..50 {
            s.process(128);
        }
        s.set_times(0.0, 0.01);
        s.set_voice(0, 440.0, 0.0, false);
        for _ in 0..200 {
            s.process(128);
        }
        assert!(s.process(128).iter().all(|&x| x.abs() < 1e-4));
    }
}

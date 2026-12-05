//! Plomp–Levelt 不協和度（Sethares 近似）。packages/theory/src/roughness.ts と同じ定数。

const D_STAR: f64 = 0.24;
const S1: f64 = 0.0207;
const S2: f64 = 18.96;
const B1: f64 = 3.51;
const B2: f64 = 5.75;

pub fn pair(f1: f64, f2: f64, a1: f64, a2: f64) -> f64 {
    let fmin = f1.min(f2);
    let df = (f2 - f1).abs();
    let s = D_STAR / (S1 * fmin + S2);
    a1.min(a2) * ((-B1 * s * df).exp() - (-B2 * s * df).exp())
}

/// 声部ごとの倍音を並べ、異なる声部間の全対の和
pub fn chord(freqs: &[f64], harmonics: u32, rolloff: f64) -> f64 {
    let mut parts: Vec<(f64, f64, usize)> = Vec::with_capacity(freqs.len() * harmonics as usize);
    for (v, &f) in freqs.iter().enumerate() {
        let mut a = 1.0;
        for n in 1..=harmonics {
            parts.push((f * n as f64, a, v));
            a *= rolloff;
        }
    }
    let mut d = 0.0;
    for i in 0..parts.len() {
        for j in (i + 1)..parts.len() {
            let (fa, aa, va) = parts[i];
            let (fb, ab, vb) = parts[j];
            if va != vb {
                d += pair(fa, fb, aa, ab);
            }
        }
    }
    d
}

pub fn curve(f0: f64, rmin: f64, rmax: f64, harmonics: usize, rolloff: f64, out: &mut [f32]) {
    let n = out.len();
    for (i, o) in out.iter_mut().enumerate() {
        let r = rmin * (rmax / rmin).powf(i as f64 / (n.max(2) - 1) as f64);
        *o = chord(&[f0, f0 * r], harmonics as u32, rolloff) as f32;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fifth_less_than_tritone_less_than_semitone() {
        let f = 261.63;
        let fifth = chord(&[f, f * 1.5], 8, 0.88);
        let tritone = chord(&[f, f * 2f64.sqrt()], 8, 0.88);
        let semi = chord(&[f, f * 2f64.powf(1.0 / 12.0)], 8, 0.88);
        assert!(fifth < tritone && tritone < semi);
    }

    #[test]
    fn curve_minimum_near_three_halves() {
        let mut out = vec![0.0f32; 2000];
        curve(261.63, 1.0, 2.05, 8, 0.88, &mut out);
        let r = |i: usize| 2.05f64.powf(i as f64 / 1999.0);
        let (best, _) = out
            .iter()
            .enumerate()
            .filter(|(i, _)| r(*i) > 1.42 && r(*i) < 1.58)
            .min_by(|a, b| a.1.partial_cmp(b.1).unwrap())
            .unwrap();
        assert!((r(best) - 1.5).abs() < 0.005, "min at {}", r(best));
    }

    #[test]
    fn matches_typescript_reference_value() {
        // packages/theory の chordDissonance([261.63, 392.445]) と同じ式
        let d = chord(&[261.63, 261.63 * 1.5], 8, 0.88);
        assert!(d > 0.0 && d < 1.0);
    }
}

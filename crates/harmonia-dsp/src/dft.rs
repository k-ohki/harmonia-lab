//! ピッチクラス集合の DFT：f_k = Σ_{x∈A} e^{−2πikx/12}, k = 0..6

pub fn pc_dft(mask: u32) -> [(f64, f64); 7] {
    let mut out = [(0.0, 0.0); 7];
    for (k, o) in out.iter_mut().enumerate() {
        let mut re = 0.0;
        let mut im = 0.0;
        for x in 0..12 {
            if mask & (1 << x) != 0 {
                let th = -std::f64::consts::TAU * (k * x) as f64 / 12.0;
                re += th.cos();
                im += th.sin();
            }
        }
        *o = (re, im);
    }
    out
}

pub fn mask_of(pcs: &[u32]) -> u32 {
    pcs.iter().fold(0, |m, &p| m | (1 << (p % 12)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mag(c: (f64, f64)) -> f64 {
        (c.0 * c.0 + c.1 * c.1).sqrt()
    }

    #[test]
    fn augmented_triad_f3_is_3() {
        let c = pc_dft(mask_of(&[0, 4, 8]));
        assert!((mag(c[3]) - 3.0).abs() < 1e-9);
    }

    #[test]
    fn transposition_invariant_magnitudes() {
        let a = pc_dft(mask_of(&[0, 4, 7]));
        let b = pc_dft(mask_of(&[5, 9, 0]));
        for k in 0..7 {
            assert!((mag(a[k]) - mag(b[k])).abs() < 1e-9);
        }
    }

    #[test]
    fn f0_is_cardinality() {
        assert!((pc_dft(mask_of(&[0, 2, 4, 5, 7, 9, 11]))[0].0 - 7.0).abs() < 1e-9);
    }
}

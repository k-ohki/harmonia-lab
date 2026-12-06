//! harmonia-dsp — harmonia-lab の DSP コア。
//!
//! - 加算合成：各声部 = Σ_k a_k·e_k(t)·sin(2π r_k f t)。部分音の比 r_k は任意（鉄琴のような非整数倍も可）、
//!   e_k は打鍵からの指数減衰。
//! - 不協和度：Plomp–Levelt 曲線の Sethares 近似（packages/theory と同じ定数）。
//! - ピッチクラス集合の DFT（Z12 上）。
//!
//! 依存クレートなし。WASM へは `#[no_mangle] extern "C"` で公開し、wasm-bindgen を使わない
//! （AudioWorklet 内で `new WebAssembly.Instance(module, {})` だけで動かすため）。

pub mod dissonance;
pub mod drums;
pub mod dft;
pub mod synth;

pub use synth::Synth;

// ------------------------------------------------------------------ C ABI

use std::alloc::{alloc as raw_alloc, dealloc as raw_dealloc, Layout};

/// JS から f32 配列用のメモリを確保する
#[no_mangle]
pub extern "C" fn alloc_f32(len: usize) -> *mut f32 {
    let layout = Layout::array::<f32>(len.max(1)).unwrap();
    unsafe { raw_alloc(layout) as *mut f32 }
}

#[no_mangle]
pub extern "C" fn free_f32(ptr: *mut f32, len: usize) {
    let layout = Layout::array::<f32>(len.max(1)).unwrap();
    unsafe { raw_dealloc(ptr as *mut u8, layout) }
}

#[no_mangle]
pub extern "C" fn synth_new(sample_rate: f32) -> *mut Synth {
    Box::into_raw(Box::new(Synth::new(sample_rate)))
}

#[no_mangle]
pub extern "C" fn synth_free(s: *mut Synth) {
    if !s.is_null() {
        unsafe { drop(Box::from_raw(s)) }
    }
}

/// 声部 i の目標周波数・目標音量。snap != 0 なら周波数を即座に設定（無音からの発音）
#[no_mangle]
pub extern "C" fn synth_voice(s: *mut Synth, i: u32, freq: f32, gain: f32, snap: u32) {
    let s = unsafe { &mut *s };
    s.set_voice(i as usize, freq, gain, snap != 0);
}

/// グライドと音量変化の時間（秒）
#[no_mangle]
pub extern "C" fn synth_times(s: *mut Synth, glide: f32, attack_or_release: f32) {
    let s = unsafe { &mut *s };
    s.set_times(glide, attack_or_release);
}

/// 部分音の数（1..=16）
#[no_mangle]
pub extern "C" fn synth_partial_count(s: *mut Synth, n: u32) {
    let s = unsafe { &mut *s };
    s.set_partial_count(n as usize);
}

/// 部分音 i：基音に対する比・振幅・減衰の時定数（秒、0 以下で減衰なし）
#[no_mangle]
pub extern "C" fn synth_partial(s: *mut Synth, i: u32, ratio: f32, amp: f32, decay: f32) {
    let s = unsafe { &mut *s };
    s.set_partial(i as usize, ratio, amp, decay);
}

#[no_mangle]
pub extern "C" fn synth_vibrato(s: *mut Synth, rate_hz: f32, depth_cents: f32) {
    let s = unsafe { &mut *s };
    s.set_vibrato(rate_hz, depth_cents);
}

/// 減衰モード（打鍵）なら 1、持続なら 0
#[no_mangle]
pub extern "C" fn synth_decaying(s: *mut Synth, on: u32) {
    let s = unsafe { &mut *s };
    s.set_decaying(on != 0);
}

/// 声部 i を打鍵（包絡を 1 に戻す）
#[no_mangle]
pub extern "C" fn synth_strike(s: *mut Synth, i: u32) {
    let s = unsafe { &mut *s };
    s.strike(i as usize);
}

/// n サンプル生成し、内部バッファへのポインタを返す
#[no_mangle]
pub extern "C" fn synth_process(s: *mut Synth, n: u32) -> *const f32 {
    let s = unsafe { &mut *s };
    s.process(n as usize).as_ptr()
}

/// 基準 f0 に対し比 r ∈ [rmin, rmax]（対数等間隔）の不協和度曲線を out に書く
#[no_mangle]
pub extern "C" fn dissonance_curve(f0: f32, rmin: f32, rmax: f32, harmonics: u32, out: *mut f32, samples: u32) {
    let out = unsafe { std::slice::from_raw_parts_mut(out, samples as usize) };
    dissonance::curve(f0 as f64, rmin as f64, rmax as f64, harmonics as usize, 0.88, out);
}

/// freqs（n 個）の和音の不協和度
#[no_mangle]
pub extern "C" fn chord_dissonance(freqs: *const f32, n: u32, harmonics: u32) -> f32 {
    let f = unsafe { std::slice::from_raw_parts(freqs, n as usize) };
    let f64s: Vec<f64> = f.iter().map(|&x| x as f64).collect();
    dissonance::chord(&f64s, harmonics, 0.88) as f32
}

/// ピッチクラス集合（12bit マスク）の DFT。out に (re, im) × 7 = 14 個
#[no_mangle]
pub extern "C" fn pc_dft(mask: u32, out: *mut f32) {
    let out = unsafe { std::slice::from_raw_parts_mut(out, 14) };
    let c = dft::pc_dft(mask);
    for (k, (re, im)) in c.iter().enumerate() {
        out[2 * k] = *re as f32;
        out[2 * k + 1] = *im as f32;
    }
}

/// ドラム・ベースの音（drums::KICK など）を out に n サンプル書く。p1, p2 は調整値（0 で既定）
#[no_mangle]
pub extern "C" fn render_drum(kind: u32, sample_rate: f32, out: *mut f32, n: u32, p1: f32, p2: f32) {
    let out = unsafe { std::slice::from_raw_parts_mut(out, n as usize) };
    drums::render(kind, sample_rate as f64, out, p1 as f64, p2 as f64);
}

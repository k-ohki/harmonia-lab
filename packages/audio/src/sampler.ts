/**
 * サンプラー：iPad などで数秒録音した音、または音声ファイルを取り込み、解析して楽器として使う。
 *  - 録音：getUserMedia + MediaRecorder（iPad の Safari でも動く。ユーザー操作の中で開始する）
 *  - 取り込み：<input type="file" accept="audio/*">（ボイスメモなどから）
 *  - 解析：無音の切り詰め・正規化、基本周波数（YIN）、部分音 → 自分の音の「音色」
 *  - 保存：IndexedDB（このブラウザだけ。使えない環境では保存しない）
 */
import type { Timbre } from "@harmonia/theory";
import { analyzePartials, detectPitch, type MeasuredPartial, prepareSamples } from "./analysis.ts";

export interface SampleInfo {
  id: string;
  name: string;
  sampleRate: number;
  /** 正規化済みのモノラル PCM */
  data: Float32Array;
  /** 基本周波数（周期的でなければ null ＝ 打楽器的） */
  f0: number | null;
  clarity: number;
  partials: MeasuredPartial[];
  createdAt: number;
}

export function analyzeSample(name: string, raw: Float32Array, sampleRate: number): SampleInfo {
  const data = prepareSamples(raw, sampleRate, { maxSeconds: 6 });
  const pitch = detectPitch(data, sampleRate);
  const { partials } = analyzePartials(data, sampleRate, pitch?.f0 ?? null, 8);
  return {
    id: `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    name,
    sampleRate,
    data,
    f0: pitch?.f0 ?? null,
    clarity: pitch?.clarity ?? 0,
    partials,
    createdAt: Date.now(),
  };
}

function toMono(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i]! += d[i]! / buf.numberOfChannels;
  }
  return out;
}

export async function importSampleFile(ctx: BaseAudioContext, file: File): Promise<SampleInfo> {
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  return analyzeSample(file.name.replace(/\.[^.]+$/, ""), toMono(buf), buf.sampleRate);
}

export interface Recording {
  /** 録音を止める（最大秒数に達すると自動で止まる） */
  stop(): void;
  /** 0..1 の入力レベル（メーター用） */
  level(): number;
  done: Promise<SampleInfo>;
}

/** マイクから録音する。必ずボタンのクリックなどユーザー操作の中で呼ぶ */
export async function recordSample(ctx: AudioContext, maxSeconds = 5, name = "録音"): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("この環境ではマイクが使えません（ファイルの読み込みは使えます）");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const tmp = new Float32Array(an.fftSize);
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  let timer = 0;
  const done = new Promise<SampleInfo>((resolve, reject) => {
    rec.onstop = async () => {
      window.clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
      src.disconnect();
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/mp4" });
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        resolve(analyzeSample(name, toMono(buf), buf.sampleRate));
      } catch (e) {
        reject(e);
      }
    };
  });
  rec.start();
  timer = window.setTimeout(() => rec.state !== "inactive" && rec.stop(), maxSeconds * 1000);
  return {
    stop: () => rec.state !== "inactive" && rec.stop(),
    level: () => {
      an.getFloatTimeDomainData(tmp);
      let p = 0;
      for (const v of tmp) p = Math.max(p, Math.abs(v));
      return p;
    },
    done,
  };
}

export function toAudioBuffer(ctx: BaseAudioContext, s: SampleInfo): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.max(1, s.data.length), s.sampleRate);
  buf.copyToChannel(s.data as Float32Array<ArrayBuffer>, 0);
  return buf;
}

/** 測った部分音から音色を作る（和音をその音色の加算合成で鳴らすため） */
export function sampleTimbre(s: SampleInfo): Timbre {
  const partials = (s.partials.length ? s.partials : [{ ratio: 1, amp: 1 }]).slice(0, 12).map((p, i) => ({
    ratio: p.ratio,
    amp: p.amp,
    decay: Math.max(0.15, 2.0 / (1 + 0.6 * i)),
  }));
  return {
    id: "sample",
    label: `録音：${s.name}`,
    description: `録音した音の部分音 ${s.partials.map((p) => p.ratio.toFixed(2)).join(" : ")}`,
    partials,
    vibrato: { rate: 0, depthCents: 0 },
    defaultStyle: "strike",
  };
}

// ------------------------------------------------------------------ IndexedDB

const DB = "harmonia-lab";
const STORE = "samples";

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSample(s: SampleInfo): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(s);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadSamples(): Promise<SampleInfo[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as SampleInfo[]).sort((a, b) => a.createdAt - b.createdAt));
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function deleteSample(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    db.transaction(STORE, "readwrite").objectStore(STORE).delete(id);
  } catch {
    /* 無視 */
  }
}

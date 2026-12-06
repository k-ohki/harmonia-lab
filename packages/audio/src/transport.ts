/**
 * トランスポート：BPM と 16 分音符のグリッドを AudioContext の時計で刻む。
 * 先読み（lookahead）で各ステップを予約し、描画側は position(t) で「いま何小節何ステップか」を得る。
 */
export interface StepEvent {
  time: number;
  bar: number;
  step: number;
  /** 1 ステップの長さ（秒） */
  dur: number;
}

export class Transport {
  bpm = 124;
  stepsPerBar = 16;
  /** 0..0.5：裏の 16 分を遅らせる量（ステップ長に対する割合） */
  swing = 0;
  private timer: number | null = null;
  private nextTime = 0;
  private bar = 0;
  private step = 0;
  private history: StepEvent[] = [];
  private targetBpm: number | null = null;
  private rampPerBar = 0;
  onStep: ((e: StepEvent) => void) | null = null;
  /** 小節の頭（ステップ 0 を予約する直前）に呼ぶ。ここで次の小節の内容を決める */
  onBar: ((bar: number, time: number) => void) | null = null;

  constructor(private ctx: AudioContext) {}

  get running(): boolean {
    return this.timer !== null;
  }

  stepDur(): number {
    return 60 / this.bpm / 4;
  }

  /** BPM を bars 小節かけて目標まで変える（小節の頭で段階的に） */
  rampBpm(target: number, bars = 4) {
    if (bars <= 0) {
      this.bpm = target;
      this.targetBpm = null;
      return;
    }
    this.targetBpm = target;
    this.rampPerBar = (target - this.bpm) / bars;
  }

  start() {
    this.stop();
    this.bar = 0;
    this.step = 0;
    this.history = [];
    this.nextTime = this.ctx.currentTime + 0.08;
    const tick = () => {
      const horizon = this.ctx.currentTime + 0.15;
      while (this.nextTime < horizon) {
        if (this.step === 0) {
          if (this.targetBpm !== null) {
            this.bpm += this.rampPerBar;
            if ((this.rampPerBar >= 0 && this.bpm >= this.targetBpm) || (this.rampPerBar < 0 && this.bpm <= this.targetBpm)) {
              this.bpm = this.targetBpm;
              this.targetBpm = null;
            }
          }
          this.onBar?.(this.bar, this.nextTime);
        }
        const d = this.stepDur();
        const swingOffset = this.step % 2 === 1 ? this.swing * d : 0;
        const ev: StepEvent = { time: this.nextTime + swingOffset, bar: this.bar, step: this.step, dur: d };
        this.onStep?.(ev);
        this.history.push(ev);
        if (this.history.length > 256) this.history.splice(0, 64);
        this.nextTime += d;
        this.step++;
        if (this.step >= this.stepsPerBar) {
          this.step = 0;
          this.bar++;
        }
      }
    };
    tick();
    this.timer = window.setInterval(tick, 25);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** 時刻 t に鳴っているステップ（描画用） */
  position(t: number): StepEvent | null {
    let cur: StepEvent | null = null;
    for (const e of this.history) {
      if (e.time <= t) cur = e;
      else break;
    }
    return cur;
  }
}

/**
 * WebGPU によるリサージュ曲線の描画。
 * 曲線の点は頂点シェーダ内で sin から直接計算する（頂点バッファ不要）。
 * インスタンスごとに少し前の時刻の曲線を描き、加算合成で残像（帯）を作る。
 */

const WGSL = /* wgsl */ `
struct U {
  mvp: mat4x4f,
  freqs: vec4f,
  phases: vec4f,
  c0: vec4f,
  c1: vec4f,
  c2: vec4f,
  c3: vec4f,
  win: f32,
  dt: f32,
  nseg: f32,
  aspect: f32,
  width: f32,
  ntrail: f32,
  level: f32,
  nvoices: f32,
};
@group(0) @binding(0) var<uniform> u: U;

struct VSOut {
  @builtin(position) pos: vec4f,
  @location(0) color: vec3f,
  @location(1) edge: f32,
};

const TAU = 6.283185307179586;

fn curve(t: f32) -> vec3f {
  let a = TAU * (u.phases + u.freqs * t);
  let s = sin(a);
  let z = select(0.0, s.z, u.nvoices > 2.5);
  return vec3f(s.x, s.y, z);
}

fn ramp(s: f32) -> vec3f {
  let k = s * 3.0;
  if (k < 1.0) { return mix(u.c0.rgb, u.c1.rgb, k); }
  if (k < 2.0) { return mix(u.c1.rgb, u.c2.rgb, k - 1.0); }
  return mix(u.c2.rgb, u.c0.rgb, k - 2.0);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VSOut {
  let seg = vi / 6u;
  let corner = vi % 6u;
  let s0 = f32(seg) / u.nseg;
  let s1 = f32(seg + 1u) / u.nseg;
  let toff = -f32(ii) * u.dt;
  let a = u.mvp * vec4f(curve(s0 * u.win + toff), 1.0);
  let b = u.mvp * vec4f(curve(s1 * u.win + toff), 1.0);
  let sa = a.xy / a.w;
  let sb = b.xy / b.w;
  var dir = (sb - sa) * vec2f(u.aspect, 1.0);
  let len = length(dir);
  dir = select(vec2f(1.0, 0.0), dir / len, len > 1e-6);
  let nrm = vec2f(-dir.y, dir.x) / vec2f(u.aspect, 1.0);
  let useB = corner == 1u || corner == 4u || corner == 5u;
  let side = select(-1.0, 1.0, corner == 2u || corner == 3u || corner == 5u);
  let p = select(a, b, useB);
  var out: VSOut;
  out.pos = vec4f(p.xy + nrm * side * u.width * p.w, p.z, p.w);
  let s = select(s0, s1, useB);
  let fade = pow(1.0 - f32(ii) / u.ntrail, 2.2);
  let head = select(0.35, 1.0, ii == 0u);
  let depth = clamp(1.6 - p.w * 0.35, 0.35, 1.2);
  out.color = ramp(s) * fade * head * depth * (0.3 + 0.7 * u.level);
  out.edge = side;
  return out;
}

@fragment
fn fs(in: VSOut) -> @location(0) vec4f {
  let e = 1.0 - abs(in.edge);
  let soft = smoothstep(0.0, 0.8, e);
  return vec4f(in.color * soft, 1.0);
}
`;

export interface GpuParams {
  mvp: Float32Array;
  freqs: number[];
  phases: number[];
  colors: [number, number, number][];
  win: number;
  dt: number;
  nseg: number;
  width: number;
  ntrail: number;
  level: number;
  nvoices: number;
}

export class LissajousGPU {
  private constructor(
    private device: GPUDevice,
    private context: GPUCanvasContext,
    private pipeline: GPURenderPipeline,
    private ubuf: GPUBuffer,
    private bind: GPUBindGroup,
    private canvas: HTMLCanvasElement,
  ) {}

  static async create(canvas: HTMLCanvasElement): Promise<LissajousGPU | null> {
    if (!("gpu" in navigator)) return null;
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      device.addEventListener("uncapturederror", (e) => console.error("WebGPU:", (e as GPUUncapturedErrorEvent).error.message));
      const context = canvas.getContext("webgpu");
      if (!context) return null;
      const format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({ device, format, alphaMode: "opaque", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      const module = device.createShaderModule({ code: WGSL });
      const info = await module.getCompilationInfo();
      for (const m of info.messages) console[m.type === "error" ? "error" : "warn"](`WGSL ${m.lineNum}:${m.linePos} ${m.message}`);
      const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [
            {
              format,
              blend: {
                color: { srcFactor: "one", dstFactor: "one", operation: "add" },
                alpha: { srcFactor: "one", dstFactor: "one", operation: "add" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
      });
      const ubuf = device.createBuffer({ size: 52 * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
      return new LissajousGPU(device, context, pipeline, ubuf, bind, canvas);
    } catch (e) {
      console.warn("WebGPU init failed, falling back to Canvas2D", e);
      return null;
    }
  }

  /** デバッグ用：直近フレームの明るいピクセル数を数える */
  async debugBrightPixels(): Promise<number> {
    const tex = this.context.getCurrentTexture();
    const w = tex.width, hgt = tex.height;
    const bpr = Math.ceil((w * 4) / 256) * 256;
    const buf = this.device.createBuffer({ size: bpr * hgt, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, hgt]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const d = new Uint8Array(buf.getMappedRange());
    let n = 0;
    for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) if (d[y * bpr + x * 4 + 1]! > 60) n++;
    buf.unmap();
    return n;
  }

  render(p: GpuParams) {
    const d = new Float32Array(52);
    d.set(p.mvp, 0);
    for (let i = 0; i < 4; i++) {
      d[16 + i] = p.freqs[i] ?? 0;
      d[20 + i] = p.phases[i] ?? 0;
    }
    for (let i = 0; i < 4; i++) {
      const c = p.colors[i % p.colors.length] ?? [1, 1, 1];
      d.set([c[0], c[1], c[2], 1], 24 + i * 4);
    }
    d.set([p.win, p.dt, p.nseg, this.canvas.width / this.canvas.height, p.width, p.ntrail, p.level, p.nvoices], 40);
    this.device.queue.writeBuffer(this.ubuf, 0, d);
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          clearValue: { r: 0.035, g: 0.04, b: 0.055, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bind);
    pass.draw(p.nseg * 6, p.ntrail);
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }
}

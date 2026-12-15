"use strict";
const DriftSplice = (() => {
  // t interpolates from the tail to the head. Family parameter a is the
  // fractional boost at the midpoint. All curves have flat tips at both ends.
  const curves = [-0.12, 0, 0.12, 0.25, Math.SQRT2 - 1, 0.56, 0.75],
    bands = 12;
  function ramp(F) {
    const w = new Float64Array(F),
      h = new Float64Array(F);
    for (let i = 0; i < F; i++) {
      const x = i / (F - 1);
      w[i] = x * x * (3 - 2 * x);
      h[i] = 4 * w[i] * (1 - w[i]);
    }
    return { w, h };
  }
  function domain(N, L, F, keep) {
    if (![N, L, F].every(Number.isInteger) || L < 4 || F < bands || 2 * F > L || N < L + F)
      throw Error("音源至少需要覆盖循环时长与淡化时长之和，淡化不能超过循环的一半。");
    let first = 0,
      last = N - L - F;
    if (keep) {
      const [a, b] = keep;
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b > N || b <= a)
        throw Error("保留区间必须位于音源内，且终点晚于起点。");
      // [a,b) must lie inside the unchanged interval [s+F,s+L).
      first = Math.max(0, b - L);
      last = Math.min(last, a - F);
    }
    if (first > last) throw Error("找不到完整保留该区间的接缝。请缩短保留段或淡化时间，也可以加长循环。");
    return { first, last };
  }
  function validate(ch) {
    if (
      !Array.isArray(ch) ||
      ![1, 2].includes(ch.length) ||
      !ch[0].length ||
      ch.some((c) => c.length !== ch[0].length)
    )
      throw Error("需要单声道或双声道音源。");
    for (const c of ch)
      for (let i = 0; i < c.length; i++)
        if (!Number.isFinite(c[i]) || Math.abs(c[i]) > 1)
          throw Error("音源有非数值或超过满幅的采样，请先调整音量。");
  }
  // For each fixed blend b and h=4w(1-w), sum b², 2hb², h²b².
  // Exactly evaluate the power of all gain curves as quadratics, without
  // rendering every candidate. Keep L/R and the mono fold-down independent.
  function profile(ch, L, F, s, shape) {
    const { w, h } = shape,
      m = ch.length === 1 ? 1 : 3;
    const left = ch[0],
      right = ch[1] || left,
      stride = bands * 4;
    const stats = new Float64Array(stride * m),
      tails = [0, 0, 0],
      heads = [0, 0, 0];
    let maxA = Infinity;
    for (let i = 0; i < F; i++) {
      const u = left[s + L + i],
        v = left[s + i],
        r = right[s + L + i],
        q = right[s + i],
        p = w[i],
        g = h[i];
      const group = Math.floor((i * bands) / F) * 4;
      for (let k = 0; k < m; k++) {
        const old = k === 0 ? u : k === 1 ? r : (u + r) / 2,
          next = k === 0 ? v : k === 1 ? q : (v + q) / 2;
        const base = (1 - p) * old + p * next,
          sq = base * base,
          idx = k * stride + group;
        tails[k] += old * old;
        heads[k] += next * next;
        stats[idx] += (1 - p) * old * old + p * next * next;
        stats[idx + 1] += sq;
        stats[idx + 2] += 2 * g * sq;
        stats[idx + 3] += g * g * sq;
        if (k < 2 && g > 0 && Math.abs(base) > 0.57) maxA = Math.min(maxA, (1 / Math.abs(base) - 1) / g);
      }
    }
    let mismatch = 0;
    const floor = 1e-7;
    for (let k = 0; k < m; k++)
      mismatch = Math.max(
        mismatch,
        Math.abs(10 * Math.log10((tails[k] + floor * F) / (heads[k] + floor * F))),
      );
    const options = curves.map((a) => {
      if (a > maxA) return null;
      let worst = 0,
        sum = 0;
      const db = [];
      for (let k = 0; k < m; k++) {
        const channel = [];
        for (let j = 0; j < bands; j++) {
          const idx = k * stride + j * 4,
            eps = floor * (Math.ceil(((j + 1) * F) / bands) - Math.ceil((j * F) / bands));
          const energy = stats[idx + 1] + a * (stats[idx + 2] + a * stats[idx + 3]);
          const d = 10 * Math.log10((Math.max(0, energy) + eps) / (stats[idx] + eps));
          channel.push(d);
          worst = Math.max(worst, Math.abs(d));
          sum += Math.abs(d);
        }
        db.push(channel);
      }
      const mean = sum / (m * bands);
      return { a, worst, mean, db, score: worst + 0.25 * mean + 0.15 * mismatch };
    });
    return { s, mismatch, options };
  }
  function search(ch, { L, F, keep = null, steps = 180 }) {
    validate(ch);
    if (!Number.isInteger(steps) || steps < 2 || steps > 512) throw Error("扫描步数超出范围。");
    const bounds = domain(ch[0].length, L, F, keep),
      { first, last } = bounds,
      shape = ramp(F);
    const size = Math.min(last - first + 1, steps),
      grid = [];
    let best = null;
    for (let i = 0; i < size; i++) {
      const s = first + Math.round(((last - first) * i) / Math.max(1, size - 1));
      const p = profile(ch, L, F, s, shape);
      grid.push(p);
      p.options.forEach((o, j) => {
        if (!o) return;
        if (!best || o.score < best.score || (o.score === best.score && Math.abs(o.a) < Math.abs(best.a)))
          best = { i, j, a: o.a, score: o.score };
      });
    }
    return { L, F, keep, bounds, grid, best };
  }
  function render(ch, { L, F, s, a }) {
    if (!Number.isInteger(s) || s < 0 || s + L + F > ch[0].length || !Number.isFinite(a))
      throw Error("无效的接缝参数。");
    const { w, h } = ramp(F);
    return ch.map((c) => {
      const out = new Float32Array(L);
      for (let i = 0; i < F; i++) out[i] = ((1 - w[i]) * c[s + L + i] + w[i] * c[s + i]) * (1 + a * h[i]);
      out.set(c.subarray(s + F, s + L), F);
      return out;
    });
  }
  function wav(ch, rate) {
    const count = ch.length,
      frames = ch[0].length,
      bytes = frames * count * 4;
    const buf = new ArrayBuffer(56 + bytes),
      v = new DataView(buf);
    const ascii = (i, s) => Array.from(s).forEach((x, k) => v.setUint8(i + k, x.charCodeAt(0)));
    const u16 = (i, n) => v.setUint16(i, n, true),
      u32 = (i, n) => v.setUint32(i, n, true);
    ascii(0, "RIFF");
    u32(4, 48 + bytes);
    ascii(8, "WAVE");
    ascii(12, "fmt ");
    u32(16, 16);
    u16(20, 3);
    u16(22, count);
    u32(24, rate);
    u32(28, rate * count * 4);
    u16(32, count * 4);
    u16(34, 32);
    ascii(36, "fact");
    u32(40, 4);
    u32(44, frames);
    ascii(48, "data");
    u32(52, bytes);
    for (let i = 0; i < frames; i++)
      for (let k = 0; k < count; k++) v.setFloat32(56 + 4 * (i * count + k), ch[k][i], true);
    return buf;
  }
  function demo(rate = 48000, seed = 447) {
    const channels = [new Float32Array(rate * 14), new Float32Array(rate * 14)];
    const rnd = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    };
    const tau = 2 * Math.PI;
    let foam = 0,
      wind = 0,
      side = 0;
    for (let i = 0; i < channels[0].length; i++) {
      const t = i / rate;
      const swell = 0.55 + 0.35 * Math.sin(1.82 * t + 0.5 * Math.sin(t * 0.9)) + 0.09 * Math.sin(4 * t);
      foam = 0.83 * foam + 0.17 * rnd();
      wind = 0.986 * wind + 0.014 * rnd();
      side = 0.87 * side + 0.13 * rnd();
      const bells =
        t < 6.1
          ? 0
          : 0.042 *
            Math.exp(-1.55 * (t - 6.1)) *
            (1 - Math.exp(-70 * (t - 6.1))) *
            (Math.sin(t * tau * 523.25) + 0.5 * Math.sin(t * tau * 787.4));
      const bed =
        (0.56 * foam + 0.48 * wind) * swell +
        0.022 * Math.sin(t * tau * 110.06 + 0.75 * Math.sin(2 * t)) +
        bells;
      channels[0][i] = bed + 0.12 * side;
      channels[1][i] = bed - 0.16 * side + 0.021 * Math.sin(t * tau * 164.8);
    }
    return channels;
  }
  return { curves, bands, ramp, domain, validate, profile, search, render, wav, demo };
})();
if (typeof module !== "undefined") module.exports = DriftSplice;

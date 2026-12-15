"use strict";
const D = DriftSplice,
  $ = (id) => document.getElementById(id);
let audio = null,
  rate = 48000,
  ch,
  result = null,
  pick,
  job = null,
  revision = 0,
  reader = 0,
  drag = null,
  monitor = "tuned",
  source = null,
  playing = "",
  startAt = 0,
  offset = 0,
  cycle = 0,
  raf = 0;
const sec = (x) => (x / rate).toFixed(3),
  frames = (x) => Math.round(x * rate);
const fmt = (x) => {
  const t = Math.round(x * 100);
  return (
    String(Math.floor(t / 6000)).padStart(2, "0") + ":" + ((t % 6000) / 100).toFixed(2).padStart(5, "0")
  );
};
const rect = (x, y, w, h, c, opacity = 1) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" fill="' +
  c +
  '" opacity="' +
  opacity +
  '"/>';
const txt = (x, y, t, c = "#b3afc6", s = 13, anchor = "middle") =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" text-anchor="' +
  anchor +
  '" fill="' +
  c +
  '" font-family="Consolas, monospace" font-size="' +
  s +
  '">' +
  t +
  "</text>";
function status(msg, error = false) {
  if (error && !result) $("details").textContent = msg;
  $("status").textContent = msg;
  $("status").classList.toggle("error", error);
}
function getAudio() {
  if (!audio) audio = new AudioContext({ sampleRate: 48000 });
  return audio;
}
function resize(id, w, h) {
  const svg = $(id);
  svg.setAttribute("viewBox", "0 0 " + w + " " + h);
}
function wave(preview = null) {
  const W = $("track").clientWidth,
    H = $("track").clientHeight,
    n = ch[0].length;
  if (!W) return;
  resize("wave", W, H);
  const x = (k) => (W * k) / n,
    Y = H * 0.55;
  const keep = preview || ($("lock").checked ? [frames(+$("a").value), frames(+$("b").value)] : null);
  let bg = "",
    fg = "",
    defs = "",
    base = "#615c7d";
  const ticks = W < 560 ? 4 : 10;
  for (let k = 0; k <= ticks; k++) {
    const z = k / ticks;
    bg +=
      rect(z * W, 23, 1, H - 23, "#393645") +
      txt(
        z * W,
        13,
        ((n / rate) * z).toFixed(1) + "s",
        "#a6a2b8",
        11,
        k === 0 ? "start" : k === ticks ? "end" : "middle",
      );
  }
  if (result) {
    const { s, L, F } = settings();
    bg += rect(x(s), 24, x(L + F), H - 24, "#b5a2ff", 0.07);
    for (const [start, c] of [
      [s, "#b49cff"],
      [s + L, "#ff998c"],
    ]) {
      bg += rect(x(start), 24, x(F), H - 24, c, 0.19);
      fg += rect(x(start), 24, 1, H - 24, c) + rect(x(start + F) - 1, 24, 1, H - 24, c);
    }
    const stops = [
      [0, base],
      [s, base],
      [s, "#c8b7ff"],
      [s + F, "#af9af5"],
      [s + L, "#9485e6"],
      [s + L, "#ffac90"],
      [s + L + F, "#ff9a82"],
      [s + L + F, base],
    ];
    defs +=
      '<linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' +
      W +
      '" y2="0">' +
      stops.map(([t, c]) => '<stop offset="' + t / n + '" stop-color="' + c + '"/>').join("") +
      "</linearGradient>";
    base = "url(#ink)";
  }
  let path = "",
    peak = 0;
  const maxes = [];
  for (let k = 0; k < W; k += 2) {
    let m = 0;
    const end = Math.min(n, Math.floor(((k + 2) * n) / W));
    for (let i = Math.floor((k * n) / W); i < end; i++)
      m = Math.max(m, Math.abs(ch[0][i]), ch[1] ? Math.abs(ch[1][i]) : 0);
    peak = Math.max(peak, m);
    maxes.push(m);
  }
  for (let j = 0; j < maxes.length; j++) {
    const h = Math.max(1, Math.pow(maxes[j] / (peak || 1), 0.8) * H * 0.39);
    path += "M" + (j * 2 + 0.75) + " " + (Y - h).toFixed(1) + "v" + (2 * h).toFixed(1);
  }
  const bars = '<path d="' + path + '" fill="none" stroke-width="1.45" stroke="';
  if (keep && keep[1] > keep[0] && keep[0] >= 0 && keep[1] <= n) {
    const [a, b] = keep.map(x),
      color = "#84efd2";
    bg += rect(a, 24, b - a, H - 24, color, 0.13);
    defs += '<clipPath id="protected">' + rect(a, 24, b - a, H, "white") + "</clipPath>";
    fg +=
      bars +
      color +
      '" clip-path="url(#protected)"/>' +
      rect(a, 24, 1.4, H - 24, color) +
      rect(b - 1.4, 24, 1.4, H - 24, color);
    for (const z of [a, b]) fg += rect(z - 3, 24, 6, 11, color);
  }
  $("wave").innerHTML = "<defs>" + defs + "</defs>" + bg + bars + base + '"/>' + fg;
}
function settings() {
  const { L, F } = result,
    p = result.grid[pick.i],
    o = p.options[pick.j];
  return { s: p.s, L, F, a: o.a };
}
function color(v) {
  const stops = [
    [123, 239, 203],
    [95, 81, 159],
    [56, 45, 79],
    [192, 90, 110],
    [251, 155, 127],
  ];
  const t = Math.max(0, Math.min(3.999, Math.log2(0.5 + v) * 1.58)),
    k = Math.floor(t);
  return "rgb(" + stops[k].map((c, i) => Math.round(c + (t - k) * (stops[k + 1][i] - c))).join(",") + ")";
}
function gain(a) {
  return (a > 0 ? "+" : "") + Math.round(a * 100) + "%";
}
function heat() {
  if (!result) return;
  const W = $("mapwrap").clientWidth,
    H = $("mapwrap").clientHeight;
  const grid = result.grid,
    h = (H - 23) / D.curves.length,
    w = (W - 45) / grid.length;
  resize("heat", W, H);
  let s = "";
  D.curves.forEach((a, j) => {
    const y = (D.curves.length - j - 1) * h;
    s += txt(37, y + h / 2 + 4, gain(a), j === pick.j ? "#fbfaff" : "#b7aec8", 11, "end");
    grid.forEach((p, i) => {
      const o = p.options[j];
      s += rect(45 + i * w, y, w + 0.25, h - 1, o ? color(o.score) : "#100f14");
    });
  });
  const ticks = grid.length === 1 ? 0 : Math.min(grid.length - 1, W < 550 ? 3 : 6);
  for (let t = 0; t <= ticks; t++) {
    const i = Math.round((t / (ticks || 1)) * (grid.length - 1));
    s += txt(
      t === 0 ? 45 : t === ticks ? W : 45 + (i + 0.5) * w,
      H - 4,
      sec(grid[i].s) + "s",
      "#bdb8ca",
      11,
      t === 0 ? "start" : t === ticks ? "end" : "middle",
    );
  }
  const x = 45 + w * (pick.i + 0.5),
    y = h * (D.curves.length - pick.j - 0.5);
  s +=
    rect(x - 0.75, 0, 1.5, H - 23, "#fff", 0.7) +
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="5.8" stroke="white" stroke-width="2.5" fill="#221842"/>';
  $("heat").innerHTML = s;
}
function show() {
  const p = result.grid[pick.i],
    o = p.options[pick.j],
    base = p.options[1],
    { s, L, F } = settings();
  $("total").textContent = result.grid.length + " × " + D.curves.length + " 组";
  $("start").innerHTML = sec(s) + " <span>s</span>";
  $("worst").innerHTML = o.worst.toFixed(2) + " <span>dB</span>";
  $("baseline").innerHTML = base.worst.toFixed(2) + " <span>dB</span>";
  $("position").textContent = "中点增益 " + gain(o.a);
  $("bands").textContent =
    o.db
      .map(
        (db, i) =>
          (ch.length === 1 ? "MONO" : ["L", "R", "MONO"][i]) +
          " " +
          Math.max(...db.map(Math.abs)).toFixed(2),
      )
      .join("　") + " dB";
  $("duration").textContent = fmt(L / rate);
  $("details").textContent =
    "输出 " +
    L.toLocaleString("en-US") +
    " 帧 · 淡化 " +
    F.toLocaleString("en-US") +
    " 帧。" +
    (result.keep ? "保留段从成品第 " + sec(result.keep[0] - s) + " 秒开始。" : "未指定保护区间。");
  $("best").disabled = pick.i === result.best.i && pick.j === result.best.j;
  wave();
  heat();
}
function enable(v) {
  for (const id of ["linear", "tuned", "play", "export", "report", "best"]) $(id).disabled = !v;
}
function clear() {
  stop();
  revision++;
  if (job) job.terminate();
  job = null;
  result = null;
  enable(false);
  $("heat").innerHTML = "";
  $("total").textContent = $("bands").textContent = $("position").textContent = "";
  for (const id of ["start", "worst", "baseline", "duration"]) $(id).textContent = "—";
  $("details").textContent = "调整参数后，请重新扫描接缝。";
  wave();
}
function scan() {
  clear();
  const id = revision;
  const L = frames(+$("length").value),
    F = frames(+$("fade").value / 1000),
    keep = $("lock").checked ? [frames(+$("a").value), frames(+$("b").value)] : null;
  try {
    if (
      L < rate * 0.5 ||
      F < rate * 0.02 ||
      F > rate * 2 ||
      ($("lock").checked && (!$("a").value || !$("b").value))
    )
      throw Error("循环至少 0.5 秒，淡化 20–2000 毫秒。请填好保留区间。");
    D.domain(ch[0].length, L, F, keep);
    status("正在扫描候选接缝…");
    const script =
      $("engine").textContent +
      "\nself.onmessage=e=>{try{postMessage(DriftSplice.search(e.data.ch,e.data.params))}catch(err){postMessage({error:err.message})}}";
    const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
    job = new Worker(url);
    URL.revokeObjectURL(url);
    job.onmessage = (e) => {
      if (id !== revision) return;
      job.terminate();
      job = null;
      if (e.data.error) {
        status(e.data.error, true);
        return;
      }
      result = e.data;
      pick = result.best;
      enable(true);
      show();
      status("已选推荐接缝 · 点击色块换方案，试听设置不会改变导出文件。");
    };
    job.onerror = () => {
      if (id === revision) status("计算线程启动失败，请在支持本地 Worker 的浏览器中打开。", true);
    };
    job.postMessage({ ch, params: { L, F, keep } });
  } catch (e) {
    status(e.message, true);
  }
}
let playbackTicket = 0;
const idle = $("play").innerHTML;
function stop() {
  playbackTicket++;
  cancelAnimationFrame(raf);
  if (source) {
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  playing = "";
  $("play").innerHTML = idle;
  $("listen").textContent = "▷ 原声";
  $("now").textContent = fmt(0);
}
async function play(mode) {
  stop();
  if (!mode || (!result && mode !== "src")) return;
  const ticket = playbackTicket;
  try {
    const ctx = getAudio();
    await ctx.resume();
    if (ticket !== playbackTicket) return;
    const raw = mode === "src";
    const cfg = raw ? null : settings();
    const signals = raw ? ch : D.render(ch, { ...cfg, a: monitor === "linear" ? 0 : cfg.a });
    const mono = $("mono").checked && signals.length === 2;
    const n = signals[0].length;
    const buffer = ctx.createBuffer(mono ? 1 : signals.length, n, rate);
    if (mono) {
      const c = buffer.getChannelData(0);
      for (let i = 0; i < n; i++) c[i] = (signals[0][i] + signals[1][i]) * 0.5;
    } else signals.forEach((c, k) => buffer.copyToChannel(c, k));
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = !raw;
    const gain = ctx.createGain();
    gain.gain.value = 0.72;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      if (ticket === playbackTicket) stop();
    };
    cycle = n / rate;
    offset = 0;
    startAt = ctx.currentTime;
    if (!raw && $("seam").checked) {
      const pre = Math.min(0.5, (cfg.L - cfg.F) / rate / 2);
      offset = cycle - pre;
      const len = pre * 2 + cfg.F / rate;
      gain.gain.setValueAtTime(0, startAt);
      gain.gain.linearRampToValueAtTime(0.72, startAt + 0.012);
      gain.gain.setValueAtTime(0.72, startAt + len - 0.012);
      gain.gain.linearRampToValueAtTime(0, startAt + len);
      source.start(startAt, offset, len);
    } else source.start(startAt);
    playing = mode;
    if (raw) $("listen").textContent = "■ 停止";
    else
      $("play").innerHTML =
        '<svg width="24" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="currentColor" rx="2"/></svg>';
    function tick() {
      $("now").textContent = fmt((ctx.currentTime - startAt + offset) % cycle);
      raf = requestAnimationFrame(tick);
    }
    tick();
  } catch {
    stop();
    status("试听失败，请检查浏览器的音频权限。", true);
  }
}
function preset(isDemo) {
  const duration = ch[0].length / rate;
  $("lock").checked = isDemo;
  $("a").value = isDemo ? 6 : (duration * 0.47).toFixed(3);
  $("b").value = isDemo ? 7.9 : (duration * 0.54).toFixed(3);
  $("a").disabled = $("b").disabled = !isDemo;
  $("length").value = isDemo ? 8 : (duration * 0.65).toFixed(3);
  $("fade").value = isDemo ? 800 : Math.min(1000, Math.floor(duration * 100));
  scan();
}
let isDemo = true;
function load(signals, sr, file, demo) {
  stop();
  ch = signals;
  rate = sr;
  isDemo = demo;
  $("filename").textContent = file;
  $("meta").textContent =
    sec(ch[0].length) + " s　/　" + rate / 1000 + " kHz　/　" + (ch.length === 2 ? "STEREO" : "MONO");
  preset(demo);
}
function example() {
  reader++;
  load(D.demo(), 48000, "暮潮 · 潮声与风铃", true);
}
async function readFile(file) {
  if (!file) return;
  const token = ++reader;
  if (file.size > 64 * 1024 * 1024) {
    status("请导入小于 64 MiB 的音频文件。", true);
    return;
  }
  stop();
  status("正在解码音频…");
  try {
    const ctx = getAudio();
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    if (token !== reader) return;
    if (buffer.numberOfChannels > 2 || buffer.duration < 1 || buffer.duration > 120) {
      status("请使用 1–120 秒的单声道或双声道录音。", true);
      return;
    }
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, k) => buffer.getChannelData(k));
    D.validate(channels);
    load(channels, buffer.sampleRate, file.name, false);
  } catch (e) {
    if (token === reader)
      status(
        e.message.includes("满幅") ? e.message : "无法解码音频，请尝试 WAV 或其他浏览器支持的格式。",
        true,
      );
  }
}
function choose(i, j) {
  if (!result.grid[i]?.options[j]) {
    status("该组合可能超过满幅，请选择其他色块。", true);
    return;
  }
  stop();
  pick = { i, j };
  show();
  status("已更新接缝。导出将使用当前选择。");
}
$("heat").onclick = (e) => {
  if (!result) return;
  const area = $("heat").getBoundingClientRect(),
    n = result.grid.length;
  const i = Math.floor(((e.clientX - area.left - 45) * n) / (area.width - 45)),
    j = D.curves.length - 1 - Math.floor(((e.clientY - area.top) * D.curves.length) / (area.height - 23));
  if (i >= 0 && i < n && j >= 0 && j < D.curves.length) choose(i, j);
};
$("best").onclick = () => choose(result.best.i, result.best.j);
const frameAt = (e) => {
  const rect = $("wave").getBoundingClientRect();
  return Math.max(
    0,
    Math.min(ch[0].length, Math.round(((e.clientX - rect.left) * ch[0].length) / rect.width)),
  );
};
$("wave").onpointerdown = (e) => {
  drag = frameAt(e);
  $("wave").setPointerCapture(e.pointerId);
};
$("wave").onpointermove = (e) => {
  if (drag !== null) wave([drag, frameAt(e)].sort((a, b) => a - b));
};
$("wave").onpointercancel = () => {
  drag = null;
  wave();
};
$("wave").onpointerup = (e) => {
  if (drag === null) return;
  const [a, b] = [drag, frameAt(e)].sort((a, b) => a - b);
  drag = null;
  if (b - a < rate * 0.02) {
    wave();
    return;
  }
  $("lock").checked = true;
  $("a").disabled = $("b").disabled = false;
  $("a").value = (a / rate).toFixed(8);
  $("b").value = (b / rate).toFixed(8);
  scan();
};
for (const id of ["a", "b", "length", "fade", "lock"])
  $(id).oninput = () => {
    $("a").disabled = $("b").disabled = !$("lock").checked;
    clear();
    status("参数已修改，点击重新扫描。");
  };
$("run").onclick = scan;
$("reset").onclick = () => preset(isDemo);
$("help").onclick = () => $("guide").showModal();
$("open").onclick = () => $("file").click();
$("file").onchange = (e) => {
  readFile(e.target.files[0]);
  e.target.value = "";
};
document.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add("drag");
};
document.ondragleave = () => document.body.classList.remove("drag");
document.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("drag");
  readFile(e.dataTransfer.files[0]);
};
$("demo").onclick = example;
$("play").onclick = () => play(playing === "loop" ? "" : "loop");
$("listen").onclick = () => play(playing === "src" ? "" : "src");
for (const id of ["linear", "tuned"])
  $(id).onclick = () => {
    monitor = id;
    for (const k of ["linear", "tuned"]) $(k).classList.toggle("on", k === id);
    play("loop");
  };
for (const id of ["mono", "seam"])
  $(id).onchange = () => {
    if (playing) play(playing);
  };
function save(ext, type, body) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = "DriftSplice." + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$("export").onclick = () => save("wav", "audio/wav", D.wav(D.render(ch, settings()), rate));
$("report").onclick = () =>
  save(
    "json",
    "application/json",
    JSON.stringify({
      version: 1,
      rate,
      channels: ch.length,
      sourceFrames: ch[0].length,
      selected: settings(),
      curves: D.curves,
      analysis: result,
    }),
  );
window.addEventListener("resize", () => {
  if (ch) {
    wave();
    heat();
  }
});
example();

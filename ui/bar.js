const $ = id => document.getElementById(id), host = window.chrome.webview, send = m => host.postMessage(m);
const worker = new Worker("worker.js"), reduced = matchMedia("(prefers-reduced-motion: reduce)");
let ready = false, settings = {}, rec = null, mic = null, finishing = false, toastT, hitT, over = false;
// ---- the pill: one shape that changes size. Clicks outside it always go to the app underneath.
let state = "booting", size = [60, 24];
function shape(name, w, h) {
  document.body.className = state = name;
  $("bar").style.width = w + "px"; $("bar").style.height = h + "px";
  clearTimeout(hitT);
  const grow = w > size[0] || h > size[1], hit = () => send({ cmd: "size", w, h });
  size = [w, h]; if (grow) hit(); else hitT = setTimeout(hit, reduced.matches ? 0 : 420);   // shrink the clickable area only once the pill has shrunk
  settle = performance.now() + 700; wake();
}
const measure = document.createElement("canvas").getContext("2d");
const widthOf = t => { measure.font = "500 14px Anek"; return Math.ceil(measure.measureText(t).width); };
const label = t => $("text").textContent = t;
function idle() {
  clearTimeout(toastT);
  if (!over) { label(""); return shape("idle", 60, 24); }
  const hold = settings.mode !== "tap" ? "Hold" : "Press", key = settings.hotkey || "";
  label(hold); const k = document.createElement("kbd"); k.textContent = key; $("text").append(k);
  shape("hover", Math.min(500, widthOf(hold + "  " + key) + 28 * 2 + 44), 40);
}
function toast(t) {
  if (rec) return hint(t);
  clearTimeout(toastT); label(t); shape("note", Math.min(520, widthOf(t) + 44), 40); toastT = setTimeout(idle, 4500);
}
const hint = t => { label(t); shape("on note", Math.min(520, widthOf(t) + 112), 44); };
function done() { shape("done", 44, 44); toastT = setTimeout(idle, 950); }
$("bar").onpointerenter = () => { over = true; if (state === "idle") idle(); };
$("bar").onpointerleave = () => { over = false; if (state === "hover") idle(); };
// ---- the feather: a quill that writes your voice. Louder speech makes taller strokes; silence leaves a flat line.
const cv = $("quill"), g = cv.getContext("2d"), CX = 280, FLOOR = 92, WAVE = 12, GOLD = "#f2a71b";   // px; WAVE is the width of one stroke
const plume = new Image(); let sprite = null; plume.onload = wake; plume.src = "feather.svg";
let level = 0, raf = 0, last = 0, settle = 0, since = 0, was = "", loud = 0, run = 0, busyAt = 0;
let ink = [], old = null, turnAt = 0;                                  // this line as [distance, height, strength], and the finished line while it fades
const pen = { x: CX - 6, y: FLOOR - 5, turn: 0, size: .19, show: 0 };  // where the nib is
const TICK = [[-5.5, .8], [-1.6, 4.7], [6.6, -3.4]];
// How loud you are compared with your own quiet and your own loud, so a soft voice or a distant microphone moves the feather just as much.
const range = { quiet: -62, loud: -34 };   // decibels; learned as you speak and kept for the next dictation
function hear(rms) {
  const db = Math.max(-75, 20 * Math.log10(rms + 1e-9));
  range.quiet += db < range.quiet ? (db - range.quiet) * .35 : .12;                       // room noise: found quickly, forgotten slowly
  range.loud = Math.max(range.quiet + 16, range.loud + (db > range.loud ? (db - range.loud) * .5 : -.06));
  const gate = range.quiet + 7, now = Math.max(0, Math.min(1, (db - gate) / (range.loud - 2 - gate)));
  level = Math.max(now, level * .6);                                                       // rises at once, falls quickly enough to show each syllable
}
function wake() { if (!raf) raf = requestAnimationFrame(paint); }
function drawPlume(k) {
  if (!plume.naturalWidth || pen.show < .02) return;
  if (!sprite || sprite.k !== k) {   // drawn once, with a dark edge so the white plume also shows on white pages
    sprite = document.createElement("canvas"); sprite.k = k; const s = .9 * k; sprite.width = sprite.height = Math.round(120 * s); const c = sprite.getContext("2d");
    c.scale(s, s); c.shadowColor = "rgb(24 22 33 / .85)"; c.shadowBlur = 5 * s; c.shadowOffsetX = 999 * s; for (let i = 0; i < 2; i++) c.drawImage(plume, -989, 10, 100, 100);   // the edge alone
    c.shadowColor = "transparent"; c.drawImage(plume, 10, 10, 100, 100);
  }
  g.save(); g.globalAlpha = pen.show; g.translate(pen.x, pen.y); g.rotate(pen.turn * Math.PI / 180); g.scale(pen.size, pen.size); g.imageSmoothingQuality = "high";
  g.drawImage(sprite, -25, -99, 120, 120); g.restore();                // the nib is at 15, 89 in the drawing
}
function tick(p) {   // the tick up to p (0 to 1); returns where its end is
  const cy = FLOOR - 22, a = .33, pts = [TICK[0]], mix = (u, v, q) => [u[0] + (v[0] - u[0]) * q, u[1] + (v[1] - u[1]) * q];
  if (p <= a) pts.push(mix(TICK[0], TICK[1], p / a)); else pts.push(TICK[1], mix(TICK[1], TICK[2], (p - a) / (1 - a)));
  g.strokeStyle = GOLD; g.lineWidth = 2.6; g.beginPath(); pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](CX + x * 1.25, cy + y * 1.25)); g.stroke();
  const e = pts.at(-1); return [CX + e[0] * 1.25, cy + e[1] * 1.25];
}
function paint(t) {
  raf = 0; const k = devicePixelRatio || 1, dt = Math.min(50, t - last || 16) / 1000; last = t;
  if (cv.width !== Math.round(560 * k)) { cv.width = Math.round(560 * k); cv.height = Math.round(120 * k); }
  if (state !== was) { if (state === "on") { ink = []; old = null; run = 0; loud = 0; turnAt = 0; } since = t; was = state; }
  const on = state === "on", busy = on && finishing, still = reduced.matches, box = $("bar"), pw = box.offsetWidth, cy = FLOOR - box.offsetHeight / 2;
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 560, 120); g.lineCap = g.lineJoin = "round";
  let to = { x: CX - 5, y: cy + 7, turn: 0, size: .19, show: state === "idle" || state === "booting" ? 1 : 0 }, ease = 1 - Math.exp(-dt * 13);
  if (state === "booting") to.turn = 9 * Math.sin(t / 330);
  if (on) {
    // Writes from left to right, faster while you speak. At the end of the line it sweeps back and starts the next one.
    const left = CX - pw / 2 + 46, room = pw - 46 - 68, line = cy + 2, busyFor = busy ? t - (busyAt = busyAt || t) : (busyAt = 0), want = busy ? .8 * Math.max(0, 1 - busyFor / 700) : level;
    loud += (want - loud) * (1 - Math.exp(-dt * (want > loud ? 30 : 13)));
    const back = turnAt ? (t - turnAt) / 300 : 1, sweeping = back < 1, settled = t - since > 200;
    if (settled && !sweeping && room > 60) {
      const from = run; run += dt * (7 + 68 * loud);
      for (let d = Math.ceil(from * 2) / 2; d < run; d += .5) { const a = Math.pow(loud, .8); ink.push([d, a * 12.5 * Math.sin(d * 2 * Math.PI / WAVE), a]); }
      if (run > room) { old = { ink, at: t }; ink = []; run = 0; turnAt = t; }
    }
    const draw = (pts, alpha) => { if (pts.length < 2) return; g.globalAlpha = alpha; g.strokeStyle = GOLD; g.lineWidth = 2.2; g.beginPath(); pts.forEach(([d, y, a], i) => g[i ? "lineTo" : "moveTo"](left + d + a * 3 * Math.cos(d * 2 * Math.PI / WAVE), line + y)); g.stroke(); g.globalAlpha = 1; };
    if (old) { const p = (t - old.at) / 420; if (p < 1) draw(old.ink, 1 - p); else old = null; }
    draw(ink, 1);
    const end = ink.at(-1) || [0, 0, 0], rest = 1 - Math.min(1, loud * 4), s = sweeping ? back * back * (3 - 2 * back) : 1;
    to = { x: left + end[0] + end[2] * 3 * Math.cos(end[0] * 2 * Math.PI / WAVE), y: line + end[1], turn: -6, size: .42, show: 1 };
    if (sweeping) { to.x = left + room * (1 - s); to.y = line - 9 * Math.sin(Math.PI * back); to.turn = -24 * Math.sin(Math.PI * back) - 6; }
    else if (!still) { to.y -= rest * (2.5 + 2 * Math.sin(t / 380)); to.turn += rest * 6 * Math.sin(t / 520) + loud * 13 * Math.sin(t / 95) - end[1] * .9; }   // floats in a pause, flicks with each stroke
    ease = settled ? 1 - Math.exp(-dt * 42) : 1 - Math.exp(-dt * 16);
  } else if (state === "done") {
    const p = still ? 1 : Math.min(1, Math.max(0, (t - since - 110) / 330)), e = tick(p * p * (3 - 2 * p)); if (p === 0) g.clearRect(0, 0, 560, 120);
    to = { x: e[0], y: e[1], turn: -6 + 10 * p, size: .3, show: t - since > 640 ? 0 : 1 }; ease = 1 - Math.exp(-dt * 34);
  }
  let moving = on || state === "booting" || state === "done" || t < settle;
  for (const q in to) { const d = to[q] - pen[q]; pen[q] += d * (still ? 1 : q === "show" ? 1 - Math.exp(-dt * 16) : q === "turn" || q === "size" ? 1 - Math.exp(-dt * 20) : ease); if (Math.abs(d) > .01) moving = true; }
  drawPlume(k);
  if (moving) wake();
}
const join = ws => ws.reduce((s, w) => s + (s && !w.join ? " " : "") + w.text, "").replace(/\s+/g, " ").trim();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function clean(t) {
  if (settings.fillers) t = t.replace(/(^|[\s,])(?:u+m+|u+h+|e+rm+|h+m+)(?=[\s,.?!]|$)[,.]?/gi, "$1").replace(/\s+/g, " ").replace(/\s([,.?!])/g, "$1").trim();
  for (const w of settings.words || []) if (w.say) t = t.replace(new RegExp("(?<![\\p{L}\\p{M}\\p{N}])" + escRe(w.say) + "(?![\\p{L}\\p{M}\\p{N}])", "giu"), () => w.write);
  return t;
}
function wav(a) {
  const b = new DataView(new ArrayBuffer(44 + 2 * a.length)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); b.setUint32(4, 36 + 2 * a.length, true); s(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, 2 * a.length, true);
  for (let i = 0; i < a.length; i++) b.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, a[i])) * 32767, true);
  return new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.readAsDataURL(new Blob([b])); });
}
// Loaded once and kept, so a dictation starts without waiting for the audio system. The microphone itself is only open while recording.
const audio = (async () => { const c = new AudioContext(); await c.audioWorklet.addModule("mic.js"); return c; })();
async function openMic(raw, onChunk) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: raw ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true });
  const ctx = await audio; await ctx.resume();
  const node = new AudioWorkletNode(ctx, "mic"); node.port.onmessage = e => onChunk(e.data);
  const src = ctx.createMediaStreamSource(stream); src.connect(node);
  return { stream, src, node };
}
const closeMic = m => { m.stream.getTracks().forEach(t => t.stop()); m.src.disconnect(); m.node.port.onmessage = null; };
async function start() {
  if (!ready) return toast("Still loading, one moment");
  if (rec || finishing) return;
  const now = new Date(), r = rec = { id: now.getTime() + "-" + Math.random().toString(36).slice(2, 6), at: now.toISOString(), lang: null, words: [], open: [], live: "", locked: false, text: "", n: 0, peak: 0, raw: true };
  clearTimeout(toastT); label(""); level = 0; shape("on", 236, 44); send({ cmd: "recording", on: true });
  const auto = settings.lang === "auto";
  worker.postMessage({ type: "start", id: r.id, auto, lang: auto ? settings.lastLang || "en" : settings.lang, words: (settings.words || []).map(w => w.write).join(", "), keepAudio: !!settings.audio });
  const onChunk = x => {
    if (rec !== r) return;
    r.n += x.length; let e = 0; for (const v of x) { e += v * v; r.peak = Math.max(r.peak, Math.abs(v)); }
    hear(Math.sqrt(e / x.length));
    if (r.n > 32000 && r.peak < 0.001) {   // some microphones are silent without the browser's own processing
      if (r.raw) { r.raw = false; r.n = 0; closeMic(mic); openMic(false, onChunk).then(m => rec === r ? mic = m : closeMic(m), fail); }
      else if (state === "on") hint("No sound. Is your microphone muted?");
    }
    worker.postMessage({ type: "audio", x }, [x.buffer]);
  };
  const fail = err => { if (rec !== r) return; cancel(); toast(err.name === "NotFoundError" ? "No microphone found" : "Microphone: " + err.message); };
  try { const m = await openMic(true, onChunk); if (rec === r) mic = m; else closeMic(m); } catch (err) { fail(err); }
}
function endMic() { if (mic) closeMic(mic); mic = null; audio.then(c => { if (!rec || finishing) c.suspend(); }); send({ cmd: "recording", on: false }); }
function stop() { if (!rec || finishing) return; finishing = true; endMic(); worker.postMessage({ type: "stop" }); }
function cancel() { if (!rec) return; const r = rec; rec = null; finishing = false; endMic(); worker.postMessage({ type: "cancel" }); send({ cmd: "live", text: "", done: true }); if (r.text) send({ cmd: "delete", id: r.id }); idle(); }
// Sends the words so far to the text box (the newest may still change) and saves the ones the engine is sure of.
function update(r, secs, extra) {
  const tidy = ws => clean(join(ws)).replace(/\s*(\.{3}|…)$/, "");  // dots only mark an unfinished sentence
  const sure = tidy(r.words); let now = extra || settings.live === false ? sure : tidy([...r.words, ...r.open]);
  if (!extra && r.open.length) now = now.replace(/[.,?!।]+$/, "");  // punctuation after the newest word is mostly a guess
  if (extra || now !== r.live) send({ cmd: "live", text: r.live = now, done: !!extra });
  if (r.locked && sure && (sure !== r.text || extra)) send({ cmd: "text", id: r.id, at: r.at, text: r.text = sure, lang: r.lang, secs, ...extra });
}
worker.onmessage = async e => {
  const m = e.data, r = rec;
  if (m.type === "ready") { ready = true; send({ cmd: "log", text: `engine ready, ${m.threads} threads, ${m.secs.toFixed(1)} s` }); idle(); }
  else if (m.type === "error") { send({ cmd: "log", text: "engine: " + m.text }); if (rec) cancel(); toast(m.fatal ? "Could not load the speech engine" : "Something went wrong. Try again."); }
  else if (!r || m.id !== r.id) return;
  else if (m.type === "events") {
    r.lang = m.lang; r.locked = m.locked; let open = r.open; if (m.reset) { r.words = []; open = []; }
    for (const v of m.ev) { if (v.type === "commit") { r.words.push(...v.words); open = []; } else if (v.type === "partial") open = [...v.open, ...v.tail]; }
    r.open = open;
    update(r, r.n / 16000);
    // When nothing is being typed anywhere, the pill shows the words itself.
    const t = settings.type === false && join([...r.words, ...open]).slice(-140); if (t && !finishing) { label(t); if (state !== "on said") shape("on said", 480, 44); }
  } else if (m.type === "stopped") {
    r.locked = true; update(r, m.secs, m.audio ? { wav: await wav(m.audio) } : {});
    if (settings.lang === "auto" && r.text && r.lang !== settings.lastLang) { settings.lastLang = r.lang; send({ cmd: "lastLang", lang: r.lang }); }
    rec = null; finishing = false; if (r.text) done(); else toast("Didn't catch any words");
  }
};
worker.onerror = e => { send({ cmd: "log", text: "worker: " + e.message }); toast("Could not load the speech engine"); };
host.addEventListener("message", e => {
  const m = e.data;
  if (m.cmd === "settings") { settings = m.settings; if (ready && !rec && (state === "idle" || state === "hover")) idle(); } else if (m.cmd === "toast") toast(m.text);
  else if (m.cmd === "toggle") rec ? stop() : start(); else if (m.cmd === "stop") setTimeout(stop, 250);  // keep the end of the last word
  else if (m.cmd === "tap") { cancel(); toast("Hold " + settings.hotkey + " while you speak"); }
});
const flip = () => rec ? stop() : start();
$("mic").onclick = flip; $("cancel").onclick = cancel; $("open").onclick = () => send({ cmd: "dash" });
// Press anywhere else on the pill to move it. A double click opens the dashboard.
$("bar").onpointerdown = e => { if (!e.button && !e.target.closest("button")) send({ cmd: "drag" }); };
$("bar").ondblclick = e => { if (!e.target.closest("button")) send({ cmd: "dash" }); };
shape("booting", 60, 24); send({ cmd: "hello" }); worker.postMessage({ type: "init" });

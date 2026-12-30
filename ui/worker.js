// TinyASR recognition worker. Engine calls adapted from Telegram's TinyASR web demo (Apache 2.0, see TINYASR-LICENSE.txt).
// One worker owns the recogniser and the language detector; messages are handled strictly in order.
const now = () => performance.now() / 1000;
let x, MEM, ctl, helpers = 0, vad;
const models = {};
let lid = 0, S = 0;
const mem = () => new Uint8Array(MEM.buffer);
const str = p => { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); };
const put = b => { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; };
const free = ([p, n]) => x.tinyasr_dealloc(p, n);
const cstr = s => put(new TextEncoder().encode((s || "") + "\0"));
function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); }
}
function parallel_for(n, task, ctx) {
  ctl[1] = n; ctl[4] = task; ctl[5] = ctx; Atomics.store(ctl, 2, 0); Atomics.store(ctl, 3, 0);
  Atomics.add(ctl, 0, 1); Atomics.notify(ctl, 0);
  for (let i; (i = Atomics.add(ctl, 2, 1)) < n;) x.tinyasr_web_task(task, ctx, i);
  for (let k = 0, d; (d = Atomics.load(ctl, 3)) < helpers; k++) if (k > 2000) Atomics.wait(ctl, 3, d);
}
async function fetchGz(name) {
  const r = await fetch("/models/" + name + ".gz");
  if (!r.ok) throw new Error("Missing model file " + name);
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
async function startEngine() {
  const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  if (threads > 1) {
    const ws = [];
    try {
      MEM = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
      ctl = new Int32Array(new SharedArrayBuffer(64));
      const mod = await WebAssembly.compile(await (await fetch("tinyasr-mt-relaxed.wasm")).arrayBuffer());
      x = new WebAssembly.Instance(mod, { env: { memory: MEM, now, parallel_for } }).exports;
      await new Promise((ok, no) => {
        let up = 0; const t = setTimeout(() => no(new Error("helper timeout")), 10000);
        for (let k = 1; k < threads; k++) {
          const w = new Worker("helper.js"); ws.push(w);
          w.onerror = no; w.onmessage = () => { if (++up === threads - 1) { clearTimeout(t); ok(); } };
          const STACK = 1 << 20;
          w.postMessage({ mod, memory: MEM, ctl, top: x.tinyasr_alloc(STACK) + STACK, tls: x.tinyasr_alloc(x.__tls_size.value) });
        }
      });
      helpers = threads - 1; return;
    } catch (e) { ws.forEach(w => w.terminate()); console.warn("single thread:", e); }
  }
  const mod = await WebAssembly.compile(await (await fetch("tinyasr-relaxed.wasm")).arrayBuffer());
  x = new WebAssembly.Instance(mod, { env: { now } }).exports; MEM = x.memory;
}
async function loadModel(file) {
  const a = put(await fetchGz(file)), v = put(vad), err = x.tinyasr_alloc(256);
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a); free(v);
  const why = str(err); x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(why || "Could not load " + file);
  if (helpers) x.tinyasr_set_parallel_for(m, x.tinyasr_web_parallel_for(), 0, helpers + 1);
  return m;
}
async function loadLid() {
  const b = put(await fetchGz("tinylid.bin")), v = put(vad);
  lid = x.tinylid_load(b[0], b[1]); x.tinylid_set_vad(lid, v[0], v[1]);
  if (helpers) x.tinylid_set_parallel_for(lid, x.tinyasr_web_parallel_for(), 0, helpers + 1);
  free(b); free(v);
}
function endSession() { if (S) { x.tinyasr_session_free(S); S = 0; } }
function newSession(lang, words) {
  endSession();
  const l = cstr(lang), err = x.tinyasr_alloc(512);
  S = x.tinyasr_session_new(models[lang === "en" ? "en" : "hi"], l[0], x.tinyasr_clock(), 1, 0, err, 512);
  const why = str(err); free(l); x.tinyasr_dealloc(err, 512);
  if (!S) throw new Error(why || "Could not start listening");
  if (words) { const c = cstr(words); x.tinyasr_session_set_context(S, c[0], 0, 0, 0); free(c); }
  push(new Float32Array(8000));  // without a moment of silence first, the engine misses speech that starts at once
}
const push = a => JSON.parse(str(withPcm(a, p => x.tinyasr_session_push(S, p, a.length))) || "[]");
// {speech: seconds of speech heard, lang, p}: only ever chooses between English and Hindi (Urdu is spoken Hindi here)
function detect(a) {
  return withPcm(a, p => {
    const o = x.tinyasr_alloc(a.length * 4), n = Number(x.tinylid_speech(lid, p, a.length, o)) / 16000;
    x.tinyasr_dealloc(o, a.length * 4);
    const c = cstr("en,hi,ur"), out = x.tinyasr_alloc(32), pr = x.tinyasr_alloc(4);
    const rc = x.tinylid_detect(lid, p, a.length, c[0], out, 32, pr);
    const r = { speech: n, lang: rc === 1 ? (str(out) === "en" ? "en" : "hi") : null, p: new Float32Array(MEM.buffer, pr, 1)[0] };
    free(c); x.tinyasr_dealloc(out, 32); x.tinyasr_dealloc(pr, 4);
    return r;
  });
}

let R = null;  // the recording: {id, auto, lang, locked, chunks, n, nextCheck, words}
const emit = (ev, reset) => postMessage({ type: "events", id: R.id, ev, reset, lang: R.lang, locked: R.locked });
function all() { const a = new Float32Array(R.n); let k = 0; for (const c of R.chunks) { a.set(c, k); k += c.length; } return a; }
function decide(final) {
  const d = detect(all().subarray(0, 30 * 16000));
  if (!d.lang) { if (final) R.locked = true; return; }
  if (!final && (d.speech < 1 || (d.p < 0.8 && d.speech < 3))) return;
  R.locked = true;
  if (d.lang === R.lang) return;
  R.lang = d.lang; newSession(R.lang, R.words);   // wrong first guess: hear the recording again in the right language
  const ev = []; for (const c of R.chunks) ev.push(...push(c));
  emit(ev, true);
}
async function handle(m) {
  if (m.type === "init") {
    const t = now();
    await startEngine();
    vad = await fetchGz("silero_vad.onnx");
    models.en = await loadModel("en-ru-uk.tzf"); models.hi = await loadModel("hi-mr-ur.tzf");
    await loadLid();
    postMessage({ type: "ready", threads: helpers + 1, secs: now() - t });
  } else if (m.type === "start") {
    R = { id: m.id, auto: m.auto, lang: m.lang, locked: !m.auto, chunks: [], n: 0, nextCheck: 1.2, words: m.words, keep: m.keepAudio };
    newSession(R.lang, R.words);
  } else if (m.type === "audio" && R && S) {
    if (R.keep || !R.locked) R.chunks.push(m.x); else R.chunks.length = 0;  // locked and not kept: free the memory
    R.n += m.x.length;
    const ev = push(m.x);
    emit(ev);
    if (!R.locked && R.n / 16000 >= R.nextCheck) { R.nextCheck += 0.8; decide(false); if (R.locked) emit([]); }
  } else if (m.type === "stop" && R) {
    if (!R.locked) decide(true);
    R.locked = true;
    emit(JSON.parse(str(x.tinyasr_session_finish(S)) || "[]")); endSession();
    postMessage({ type: "stopped", id: R.id, lang: R.lang, secs: R.n / 16000, audio: R.keep ? all() : null });
    R = null;
  } else if (m.type === "cancel") { endSession(); R = null; }
}
let queue = Promise.resolve();
onmessage = e => { queue = queue.then(() => handle(e.data)).catch(err => postMessage({ type: "error", text: String(err.message || err), fatal: e.data.type === "init" })); };

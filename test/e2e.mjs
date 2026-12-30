// End to end: real app, a WAV file as the microphone, the real hotkey message, a real text box in another process.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const [wav, lang = "auto", port = "9333"] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, ".."), dir = path.join(root, "test", "run-" + path.basename(wav, ".wav"));
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ lang, audio: true, lastLang: "en", hotkey: "F9", hotkeyMod: 0, hotkeyVk: 120, mode: "tap", words: [{ write: "vehicles", say: "transportation devices" }] }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), read = f => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } };
const until = async (what, f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) { const v = await f(); if (v) return v; } throw new Error("timed out: " + what); };
const cmd = f => fs.writeFileSync(path.join(dir, f), "");
const b = fs.readFileSync(path.resolve(wav)); const secs = b.length / 32000;
const target = spawn("powershell", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "test/target.ps1"), dir], { stdio: ["ignore", "inherit", "inherit"] });
let app;
async function page(name) {
  const t = await until(name, async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.url.endsWith(name)); } catch {} });
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const w = {};
  ws.onmessage = e => { const m = JSON.parse(e.data); if (w[m.id]) w[m.id](m.result); };
  const call = (method, params = {}) => new Promise(r => { w[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  return { ev: async x => { const r = await call("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; },
    shot: async f => fs.writeFileSync(path.join(dir, f), Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64")) };
}
try {
  const hwnd = await until("target window", () => read("hwnd.txt"));
  const t0 = Date.now();
  app = spawn(path.join(root, "dist/FeatherFlow/FeatherFlow.exe"), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir, FLOW_TEST_TARGET: hwnd, FLOW_TEST_ARGS: `--remote-debugging-port=${port} --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=${path.resolve(wav)}%noloop` } });
  const bar = await page("bar.html"), dash = await page("dash.html");
  await until("engine", () => bar.ev("typeof ready !== \"undefined\" && ready")); console.log("ready after", Date.now() - t0, "ms;", read("errors.log").trim());
  await sleep(500); cmd("focus.cmd"); await until("focus on the text box", () => read("focus.txt") === "True", 6000);
  await bar.shot("bar-idle.png");
  await bar.ev("window.T = 0; { const o = start; start = () => { T = performance.now(); return o(); } } 0"); cmd("hotkey.cmd"); await until("recording", () => bar.ev("!!rec && rec.n > 0 && (window.T1 ||= performance.now() - T)")); console.log("mic live after", Math.round(await bar.ev("T1")), "ms"); const t1 = Date.now(), live = [];
  let last = "";
  while (Date.now() - t1 < secs * 1000 + 1500) { const t = read("typed.txt"); if (t !== last) { live.push(((Date.now() - t1) / 1000).toFixed(1) + "s"); last = t; } if (Date.now() - t1 > 3000 && !fs.existsSync(path.join(dir, "bar-live.png"))) await bar.shot("bar-live.png"); await sleep(100); }
  const t2 = Date.now(); cmd("hotkey.cmd"); await until("finish", () => bar.ev("!rec")); console.log("finished", Date.now() - t2, "ms after stop; text appeared at", live.join(", "));
  await sleep(700);
  if (process.argv[6]) {   // extra checks inside the bar, for a run on a silent recording
    console.log("after silence, bar says:", await bar.ev("$('text').textContent"), "| history empty:", read("history.jsonl") === "");
    console.log("fillers:", await bar.ev(`JSON.stringify(["Um, I think, uh, it works.", "The umbrella hummed", "Hmm. Okay um yes"].map(clean))`));
    const pcm = fs.readFileSync(process.argv[6]).subarray(44).toString("base64");
    console.log("long dictation:", await bar.ev(`(async () => { const b = Uint8Array.from(atob("${pcm}"), c => c.charCodeAt(0)), one = Float32Array.from(new Int16Array(b.buffer, 0, b.length >> 1), v => v / 32768);
      const w = new Worker("worker.js"), words = []; let done; const fin = new Promise(r => done = r), up = new Promise(r => w.onmessage = e => { if (e.data.type === "ready") r(); }); w.postMessage({ type: "init" }); await up;
      w.onmessage = e => { const m = e.data; if (m.type === "events") { if (m.reset) words.length = 0; for (const v of m.ev) if (v.type === "commit") words.push(...v.words); } else if (m.type !== "ready") done(m); };
      const t = performance.now(); w.postMessage({ type: "start", id: "L", auto: true, lang: "hi", words: "" });
      for (let k = 0; k < 12; k++) for (let i = 0; i < one.length; i += 640) w.postMessage({ type: "audio", x: one.slice(i, i + 640) });
      w.postMessage({ type: "stop" }); const m = await fin, s = (performance.now() - t) / 1000; w.terminate();
      return [m.type, m.lang, Math.round(m.secs) + " s of speech in " + s.toFixed(1) + " s", words.length + " words (expect about 336)"].join(", "); })()`));
    cmd("hotkey.cmd"); await until("recording again", () => bar.ev("!!rec && rec.n > 0")); await bar.ev("cancel()"); await sleep(300);
    console.log("cancel: idle =", await bar.ev("!rec && !mic"), "| nothing saved:", read("history.jsonl") === "");
    const again = spawn(path.join(root, "dist/FeatherFlow/FeatherFlow.exe"), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir } }); const gone = await Promise.race([new Promise(r => again.on("exit", () => r(true))), sleep(4000)]); if (!gone) again.kill();
    console.log("second launch hands over and exits:", !!gone);
    await sleep(300); await bar.shot("bar-idle.png"); await dash.shot("dash-empty.png"); await dash.ev("document.querySelector('[data-tab=settings]').click()"); await dash.shot("dash-settings.png");
    fs.writeFileSync(path.join(dir, "pid.txt"), String(app.pid)); const { execFileSync } = await import("node:child_process");
    console.log(execFileSync("powershell", ["-NoProfile", "-Command", `$all=Get-CimInstance Win32_Process; $ids=@(${app.pid}); do { $n=$ids.Count; $ids=@($ids+@($all|?{$ids -contains $_.ParentProcessId}|%{$_.ProcessId})|select -Unique) } while($ids.Count -gt $n); $p=Get-Process -Id $ids -EA 0; 'memory (private): {0:N0} MB in {1} processes' -f (($p|measure PrivateMemorySize64 -Sum).Sum/1MB),$p.Count`]).toString().trim());
  }
  if (!process.argv[6]) {
  const typed = read("typed.txt"), saved = read("history.jsonl").trim().split("\n").map(l => JSON.parse(l)).at(-1);
  console.log("typed:", JSON.stringify(typed)); console.log("saved:", JSON.stringify(saved));
  console.log("focus stayed in text box:", read("focus.txt")); console.log("typed == saved:", typed.trim() === saved.text);
  console.log("audio kept:", fs.existsSync(path.join(dir, "audio", saved.id + ".wav")));
  await dash.shot("dash.png"); console.log("dashboard rows:", await dash.ev("document.querySelectorAll('.item').length"), "| stats:", await dash.ev("$('stats').innerText.replace(/\\n/g,' ')"));
  if (process.argv[5]) { console.log(await dash.ev(fs.readFileSync(process.argv[5], "utf8"))); console.log("history file after delete:", JSON.stringify(read("history.jsonl"))); }
  }
} catch (e) { console.log("FAILED", e.message, "\nlog:", read("errors.log")); process.exitCode = 1; }
finally { cmd("quit.cmd"); app?.kill(); await sleep(400); target.kill(); }

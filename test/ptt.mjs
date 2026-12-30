// Push to talk with real presses: pick a button in Settings, hold it, speak, let go. Reuses the e2e target window.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."), dir = path.join(root, "test/run-ptt"), wav = path.join(root, "test/audio/en.wav");
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ lang: "en", hotkey: "Ctrl+Shift+Space" }));  // settings from the first version
const sleep = ms => new Promise(r => setTimeout(r, ms)), read = f => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } };
const until = async (what, f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) { const v = await f(); if (v) return v; } throw new Error("timed out: " + what); };
const cmd = (f, v = "") => { fs.writeFileSync(path.join(dir, f + ".tmp"), String(v)); fs.renameSync(path.join(dir, f + ".tmp"), path.join(dir, f + ".cmd")); };
const target = spawn("powershell", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "test/target.ps1"), dir], { stdio: ["ignore", "inherit", "inherit"] });
let app, failed = 0; const ok = (n, v, x = "") => { if (!v) failed++; console.log(v ? "ok  " : "FAIL", n, x); };
async function page(name) {
  const t = await until(name, async () => { try { return (await (await fetch("http://127.0.0.1:9337/json")).json()).find(p => p.url.endsWith(name)); } catch {} });
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const w = {}; ws.onmessage = e => { const m = JSON.parse(e.data); w[m.id]?.(m.result); };
  const call = (method, params = {}) => new Promise(r => { w[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  return { ev: async x => (await call("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value, shot: async f => fs.writeFileSync(path.join(root, "shots", f), Buffer.from((await call("Page.captureScreenshot")).data, "base64")) };
}
try {
  const hwnd = await until("target", () => read("hwnd.txt"));
  app = spawn(path.join(root, "dist/FeatherFlow/FeatherFlow.exe"), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir, FLOW_TEST_TARGET: hwnd, FLOW_TEST_ARGS: `--remote-debugging-port=9337 --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=${wav}%noloop` } });
  const bar = await page("bar.html"), dash = await page("dash.html"); await until("engine", () => bar.ev("typeof ready !== 'undefined' && ready"));
  ok("old settings move to right Ctrl", (await dash.ev("S.hotkey + S.hotkeyVk")) === "Right Ctrl163");
  const pick = async (label, js) => { await dash.ev(`document.querySelector('[data-tab=settings]').click(); $('pick').click(); ${js}; 0`); await until("picked " + label, () => dash.ev(`S.hotkey === ${JSON.stringify(label)} && $('pick').textContent.startsWith(S.hotkey)`), 3000); };
  const key = (code, vk) => `{ const e = new KeyboardEvent('keydown', { code: '${code}', bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { value: ${vk} }); dispatchEvent(e); }`;
  await dash.ev(`$('pick').click(); ${key("KeyA", 65)}; 0`); ok("letter keys are refused", await dash.ev("picking")); await dash.ev(key("Escape", 27) + "0");
  const talk = async (vk, name) => {
    cmd("focus"); await until("focus", () => read("focus.txt") === "True"); const had = read("typed.txt").length;
    cmd("down", vk); await until("recording", () => bar.ev("!!rec && rec.n > 0"), 4000); await sleep(3300); const during = read("typed.txt").slice(had);
    ok(name + ": still listening while held", await bar.ev("!!rec && !finishing")); cmd("up", vk); await until("stops on release", () => bar.ev("!rec"), 3000); await sleep(500);
    ok(name + ": typed while held", during.includes("dictation app."), JSON.stringify(during)); ok(name + ": rest typed on release", read("typed.txt").length > had + during.length, JSON.stringify(read("typed.txt").slice(had)));
  };
  await pick("F8", key("F8", 119)); await dash.shot("dash-settings.png"); await talk(119, "F8");
  await pick("Mouse back button", "dispatchEvent(new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true }))"); await talk(5, "mouse"); ok("mouse button hidden from the other app", read("leak.txt") === "");
  await pick("Right Ctrl", "{ const mk = t => { const e = new KeyboardEvent(t, { code: 'ControlRight', location: 2, bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { value: 17 }); dispatchEvent(e); }; mk('keydown'); mk('keyup'); }"); await talk(163, "Right Ctrl");
  await dash.ev(`$('pick').click(); ${key("Numpad5", 101)}; 0`); await until("numpad", () => dash.ev("S.hotkey === 'Numpad5'"), 3000); ok("number pad key accepted", true);
  const n = read("history.jsonl"); await bar.ev("send({cmd:'log',text:'tap'})"); await pick("F8", key("F8", 119)); cmd("focus"); await sleep(400); fs.writeFileSync(path.join(dir, "up.cmd"), "119"); fs.writeFileSync(path.join(dir, "down.cmd"), "119"); await sleep(1500); ok("quick tap discarded", !(await bar.ev("!!rec")) && read("history.jsonl") === n, await bar.ev("$('text').textContent"));
  ok("reminder names the right button", (await bar.ev("$('text').textContent")).includes("F8")); ok("no dots added", !read("typed.txt").includes("..."));
  ok("choice is saved", JSON.parse(read("settings.json")).hotkeyVk === 119); console.log("log:", read("errors.log").trim());
} catch (e) { failed++; console.log("FAILED", e.message, read("errors.log")); }
finally { fs.writeFileSync(path.join(dir, "up.cmd"), "119"); await sleep(300); cmd("quit"); app?.kill(); await sleep(400); target.kill(); process.exitCode = failed ? 1 : 0; }

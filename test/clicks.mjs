// Clicking must keep working everywhere: after choosing a mouse button, clicking or dragging the bar, and dictating.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."), dir = path.join(root, "test/run-clicks"), wav = path.join(root, "test/audio/en.wav");
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ lang: "en", hotkey: "Ctrl+Shift+Space" }));  // settings from the first version
const sleep = ms => new Promise(r => setTimeout(r, ms)), read = f => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } };
const until = async (what, f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) { const v = await f(); if (v) return v; } throw new Error("timed out: " + what); };
const cmd = (f, v = "") => { fs.writeFileSync(path.join(dir, f + ".tmp"), String(v)); fs.renameSync(path.join(dir, f + ".tmp"), path.join(dir, f + ".cmd")); };
const target = spawn("powershell", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "test/target.ps1"), dir], { stdio: ["ignore", "inherit", "inherit"] });
let app, failed = 0; const ok = (n, v, x = "") => { if (!v) failed++; console.log(v ? "ok  " : "FAIL", n, x); };
async function page(name) {
  const t = await until(name, async () => { try { return (await (await fetch("http://127.0.0.1:9339/json")).json()).find(p => p.url.endsWith(name)); } catch {} });
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const w = {}; ws.onmessage = e => { const m = JSON.parse(e.data); w[m.id]?.(m.result); };
  const call = (method, params = {}) => new Promise(r => { w[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  return { ev: async x => (await call("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value, shot: async f => fs.writeFileSync(path.join(root, "shots", f), Buffer.from((await call("Page.captureScreenshot")).data, "base64")) };
}
try {
  const hwnd = await until("target", () => read("hwnd.txt"));
  app = spawn(path.resolve(process.argv[2] || path.join(root, "dist/FeatherFlow/FeatherFlow.exe")), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir, FLOW_TEST_TARGET: hwnd, FLOW_TEST_ARGS: `--remote-debugging-port=9339 --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=${wav}%noloop` } });
  const bar = await page("bar.html"), dash = await page("dash.html"); await until("engine", () => bar.ev("typeof ready !== 'undefined' && ready"));
  const st = () => { const [l, t, r, b, held, clicks] = read("state.txt").split(" ").map(Number); return { l, t, r, b, held, clicks }; };
  const mouse = async (...a) => { fs.rmSync(path.join(dir, "mouse.done"), { force: true }); cmd("mouse", a.join(" ")); await until("mouse", () => read("mouse.done")); await sleep(250); };
  const clickBox = async name => { const n = st().clicks; await mouse("box", 0, 2, 0, 4, 0); ok(name, st().clicks === n + 1, `clicks received ${st().clicks - n}`); };
  await clickBox("clicking works at the start");
  // 1. choose the forward button with a real press over the picker
  await dash.ev("document.querySelector('[data-tab=settings]').click(); chrome.webview.postMessage({cmd:'dash'}); 0"); await sleep(500);
  const spot = JSON.parse(await dash.ev("(() => { const r = $('pick').getBoundingClientRect(), k = devicePixelRatio; return JSON.stringify([Math.round((screenX + r.x + 20) * k), Math.round((screenY + (outerHeight - innerHeight) + r.y + 15) * k)]); })()"));
  await dash.ev("window.LOG = []; for (const t of ['blur', 'focus', 'mousedown', 'click']) addEventListener(t, e => LOG.push(t + '@' + (e.target.id || e.target.tagName || 'window')), true); 0");
  await mouse(spot[0], spot[1], 2, 0, 4, 0); console.log("     events:", await dash.ev("LOG.join(' ') + ' | focused ' + document.hasFocus()"), "| spot", spot.join(","));
  ok("picker opened by a real click", await dash.ev("picking"));
  await mouse(spot[0], spot[1], 128, 2); await sleep(400); ok("forward button chosen", (await dash.ev("S.hotkeyVk")) === 6); await mouse(spot[0], spot[1], 256, 2);
  ok("forward button not stuck down", st().held === 0); await clickBox("clicking works after choosing the button");
  // 2. a quick click on the bar's text, then use the mouse elsewhere
  let b = st(); const px = v => Math.round(v * (b.r - b.l) / 560), bx = Math.round((b.l + b.r) / 2) + px(12), by = b.b - px(40);
  await mouse(bx, by, 2, 0, 4, 0); await mouse(bx - 300, by - 300, 0, 0); await sleep(300); ok("bar stays put after a quick click", st().l === b.l && st().t === b.t, `moved ${st().l - b.l},${st().t - b.t}`); await clickBox("clicking works after clicking the bar");
  // 3. drag the bar
  b = st(); const gx = Math.round((b.l + b.r) / 2) + px(12), gy = b.b - px(40);
  await mouse(gx, gy, 2, 0); for (const d of [20, 60, 100]) await mouse(gx - d, gy - d, 0, 0); await mouse(gx - 100, gy - 100, 4, 0); ok("bar can be dragged", Math.abs(st().l - b.l + 100) < 12 && Math.abs(st().t - b.t + 100) < 12, `moved ${st().l - b.l},${st().t - b.t}`);
  await mouse(gx + 50, gy - 250, 0, 0); ok("bar lets go after dragging", Math.abs(st().l - b.l + 100) < 12); await clickBox("clicking works after dragging");
  // 4. push to talk with it, then click
  await mouse("box", 0, 128, 2); await until("recording", () => bar.ev("!!rec && rec.n > 0"), 4000); await sleep(2500); await mouse("box", 0, 256, 2); await until("stop", () => bar.ev("!rec"), 4000);
  ok("dictated with the forward button", read("history.jsonl").length > 10); ok("button not stuck afterwards", st().held === 0); await clickBox("clicking works after dictating");
} catch (e) { failed++; console.log("FAILED", e.message, read("errors.log")); }
finally { try { cmd("mouse", "300 300 4 0 256 2"); await sleep(200); } catch {} fs.writeFileSync(path.join(dir, "up.cmd"), "119"); await sleep(300); cmd("quit"); app?.kill(); await sleep(400); target.kill(); process.exitCode = failed ? 1 : 0; }

// Pictures of every dashboard page with invented dictations. node test/dash_shots.mjs [port]. The window stays hidden, so each picture is taken twice: the first one makes it draw.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const [port = "9350"] = process.argv.slice(2), root = path.resolve(import.meta.dirname, ".."), dir = path.join(root, "test/run-dash"), out = path.join(root, "shots");
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(out, { recursive: true });
const said = ["Can you check why the build is slower since Tuesday? Start with the image step, then the tests.", "Reply to Meera and say the second option works, but we need the final copy by Thursday.", "इसने हमें train, car और बाकी सब कुछ दिखाया, but the timing was too tight for one day.", "Idea for the landing page: open with the problem, show the product doing one thing well, and keep everything else below the fold.", "Remind me to renew the domain.", "Rewrite this paragraph so it sounds like a person wrote it. Shorter sentences, no buzzwords, and keep the numbers.", "Let's move the review to four and invite Kabir as well.", "Notes from the call: they like the pricing, they want a yearly plan, and support in Hindi matters more than we thought."];
const apps = ["claude", "chrome", "claude", "notion", "slack", "claude", "chrome", "notion"], now = Date.now(), lines = [];
for (let d = 0; d < 14; d++) for (let k = 0; k < [5, 3, 6, 0, 2, 7, 4, 3, 1, 0, 5, 6, 2, 4][d]; k++) { const n = (d * 3 + k) % 8; lines.push(JSON.stringify({ id: `d${d}k${k}`, at: new Date(now - d * 864e5 - k * 47 * 6e4).toISOString(), text: said[n], secs: said[n].split(" ").length / 2.4, app: apps[n], audio: k % 2 === 0 })); }
fs.writeFileSync(path.join(dir, "history.jsonl"), lines.reverse().join("\n") + "\n");
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ lang: "auto", hotkey: "Right Ctrl", hotkeyMod: 0, hotkeyVk: 163, words: [{ write: "Meera" }, { write: "TinyASR", say: "tiny a s r" }, { write: "hello@example.com", say: "my email" }] }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), app = spawn(path.join(root, "dist/FeatherFlow/FeatherFlow.exe"), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir, FLOW_TEST_ARGS: `--remote-debugging-port=${port}` } });
try {
  let t; for (let i = 0; i < 100 && !t; i++) { await sleep(100); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.url.endsWith("dash.html")); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const w = {}, errors = []; ws.onmessage = e => { const m = JSON.parse(e.data); w[m.id]?.(m.result); if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description); };
  const call = (method, params = {}) => new Promise(r => { w[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); }), ev = async x => (await call("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
  let scheme = "light"; const shot = async f => { for (let k = 0; k < 3; k++) { await call("Page.captureScreenshot", { format: "png" }); await sleep(60); } fs.writeFileSync(path.join(out, `${scheme}-${f}.png`), Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64")); };
  const size = (width, height) => call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await call("Runtime.enable");
  for (scheme of ["light", "dark"]) {
    await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: "reduce" }] }); await size(1120, 748); await sleep(400);
    for (const tab of ["insights", "history", "words", "settings"]) { await ev(`document.querySelector('[data-tab=${tab}]').click(); draw()`); await sleep(150); await shot(tab); }
    await ev("$('pick').click()"); await sleep(150); await shot("picking"); await ev("endPick({cmd:'endcapture'})");
    await size(704, 482); const wide = []; for (const tab of ["insights", "words", "settings", "history"]) { await ev(`document.querySelector('[data-tab=${tab}]').click()`); await sleep(150); wide.push(tab + " " + await ev("document.querySelector('main').scrollWidth - document.querySelector('main').clientWidth")); await shot("small-" + tab); }
    console.log(scheme, "| sideways overflow in the smallest window:", wide.join(", "));
  }
  console.log("fonts:", await ev("[...document.fonts].filter(f => f.status === 'loaded').length"), "| errors:", errors.length ? errors : "none");
} catch (e) { console.log("FAILED", e.message); process.exitCode = 1; } finally { app.kill(); }

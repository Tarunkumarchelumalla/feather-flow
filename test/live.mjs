// Live typing: words appear and get corrected while speaking, in a classic text box or a browser one, and the user's own text survives.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const [kind, clip, disturb] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, ".."), dir = path.join(root, "test/run-live-" + kind), wav = path.resolve(clip);
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ lang: "auto", hotkey: "F8", hotkeyMod: 0, hotkeyVk: 119 }));  // settings from the first version
const sleep = ms => new Promise(r => setTimeout(r, ms)), read = f => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } };
const until = async (what, f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) { const v = await f(); if (v) return v; } throw new Error("timed out: " + what); };
const cmd = (f, v = "") => { fs.writeFileSync(path.join(dir, f + ".tmp"), String(v)); fs.renameSync(path.join(dir, f + ".tmp"), path.join(dir, f + ".cmd")); };
const target = spawn("powershell", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "test/target.ps1"), dir, kind], { stdio: ["ignore", "inherit", "inherit"] });
let app, failed = 0; const ok = (n, v, x = "") => { if (!v) failed++; console.log(v ? "ok  " : "FAIL", n, x); };
async function page(name) {
  const t = await until(name, async () => { try { return (await (await fetch("http://127.0.0.1:9338/json")).json()).find(p => p.url.endsWith(name)); } catch {} });
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const w = {}; ws.onmessage = e => { const m = JSON.parse(e.data); w[m.id]?.(m.result); };
  const call = (method, params = {}) => new Promise(r => { w[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  return { ev: async x => (await call("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value, shot: async f => fs.writeFileSync(path.join(root, "shots", f), Buffer.from((await call("Page.captureScreenshot")).data, "base64")) };
}
try {
  const hwnd = await until("target", () => read("hwnd.txt"));
  app = spawn(path.join(root, "dist/FeatherFlow/FeatherFlow.exe"), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir, FLOW_TEST_TARGET: hwnd, FLOW_TEST_ARGS: `--remote-debugging-port=9338 --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=${wav}%noloop` } });
  const bar = await page("bar.html"), dash = await page("dash.html"); await until("engine", () => bar.ev("typeof ready !== 'undefined' && ready"));
  await until("target text", () => read("typed.txt").startsWith("KEEP ME")); await sleep(500); cmd("focus"); await until("focus", () => read("focus.txt") === "True"); await sleep(300);
  const secs = fs.statSync(wav).size / 32000, seen = []; cmd("down", 119); await until("recording", () => bar.ev("!!rec && rec.n > 0"), 4000);
  const t = Date.now(); let last = read("typed.txt"), hit = false, before = "";
  while (Date.now() - t < secs * 1000 + 300) { const v = read("typed.txt"); if (v && v !== last) { seen.push([((Date.now() - t) / 1000).toFixed(1), v]); last = v; }
    if (disturb && !hit && Date.now() - t > 5000) { hit = true; before = v; for (const f of ["down", "up"]) { cmd(f, 36); await sleep(150); } }  // the user presses Home in the middle
    await sleep(40); }
  cmd("up", 119); await until("stop", () => bar.ev("!rec"), 3000); await sleep(600);
  const final = read("typed.txt"), saved = JSON.parse(read("history.jsonl").trim().split("\n").at(-1)).text, norm = v => v.replace(/\u00a0/g, " ").trim();
  const fixes = seen.filter(([, v], i) => i && !v.startsWith(seen[i - 1][1])).length, gaps = seen.map(([x], i) => x - (i ? seen[i - 1][0] : 0));
  console.log(kind, path.basename(wav), "first words at", seen[0]?.[0] + "s,", seen.length, "updates,", fixes, "corrections, longest wait", Math.max(...gaps).toFixed(1) + "s");
  console.log("  steps:", seen.slice(0, 5).map(x => x[0] + "s " + norm(x[1]).slice(8)).join(" | ")); console.log("  final:", norm(final)); console.log("  saved:", saved);
  if (disturb) { ok("own text survived", final.includes("KEEP ME")); ok("earlier words survived", final.includes(norm(before).slice(8).split(" ").slice(0, 6).join(" ")), JSON.stringify(norm(before))); }
  else ok("text box ends exactly as saved", norm(final) === "KEEP ME " + saved);
  const why = read("errors.log").split("\n").filter(l => l.includes("test: ")); if (why.length) console.log("     interrupted by the PC's user or another app:\n      ", why.join("\n       "));
} catch (e) { failed++; console.log("FAILED", e.message, read("errors.log")); }
finally { fs.writeFileSync(path.join(dir, "up.cmd"), "119"); await sleep(300); cmd("quit"); app?.kill(); await sleep(400); target.kill(); process.exitCode = failed ? 1 : 0; }

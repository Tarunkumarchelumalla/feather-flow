// Films the app typing into the Claude desktop chat box and makes the demo video and GIF.
//   node demo/record.mjs                      your voice: hold your button, speak, let go; the rest is automatic
//   node demo/record.mjs --rehearse a.wav     uses a recording as the microphone and removes its text afterwards
// Options: --area x,y (top-left of the filmed strip) --link github.com/you/repo --out docs/demo
// Only a 792x300 strip is filmed, with the chat box at its bottom. Defaults fit Claude maximised on a 1920x1080 screen.
import { spawn, execFileSync, spawnSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const opt = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1]; };
const root = path.resolve(import.meta.dirname, ".."), [X, Y] = opt("area", "560,700").split(",").map(Number), W = 792, H = 300;
const voice = opt("rehearse") && path.resolve(opt("rehearse")), dir = path.join(root, "recordings", "take"), strip = path.join(root, "recordings/strip.mp4"), out = path.resolve(opt("out", path.join(root, "recordings/linkedin")));
const sleep = ms => new Promise(r => setTimeout(r, ms)), until = async (what, f, ms) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) { const v = await f(); if (v) return v; } throw new Error("Gave up waiting for " + what); };
const ps = c => execFileSync("powershell", ["-NoProfile", "-Command", c]).toString().trim();
let mine = {}; try { mine = JSON.parse(fs.readFileSync(path.join(os.homedir(), "Feather Flow Data/settings.json"), "utf8")); } catch {}
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
// A separate, empty history, so nothing private can end up in the video.
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ ...mine, lang: voice ? "en" : mine.lang || "auto", audio: true, barX: X + W / 2, barY: Y + 66, ...(voice ? { hotkey: "F8", hotkeyMod: 0, hotkeyVk: 119, mode: "hold" } : {}) }));
let app, film;
try {
  if (!voice && ps("@(Get-Process FeatherFlow, Bolo -ErrorAction SilentlyContinue).Count") !== "0") throw new Error("Please quit the running app first: right-click its icon near the clock and choose Quit. Then run this again.");
  const hwnd = ps("(Get-Process claude | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowHandle.ToInt64()");
  app = spawn(path.join(root, "dist/FeatherFlow/FeatherFlow.exe"), [], { env: { ...process.env, FLOW_TEST: "1", FLOW_DATA: dir, FLOW_TEST_TARGET: hwnd, FLOW_TEST_ARGS: voice ? `--remote-debugging-port=9340 --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=${voice}%noloop` : "" } });
  await until("the app to start", () => fs.existsSync(path.join(dir, "errors.log")) && /engine ready/.test(fs.readFileSync(path.join(dir, "errors.log"), "utf8")), 20000); await sleep(600);
  const front = ps(`Add-Type 'using System;using System.Runtime.InteropServices;public class U{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr p);[DllImport("user32.dll")]public static extern bool AttachThreadInput(uint a,uint b,bool c);[DllImport("kernel32.dll")]public static extern uint GetCurrentThreadId();}'; $h=[IntPtr]${hwnd}; $a=[U]::GetWindowThreadProcessId([U]::GetForegroundWindow(),[IntPtr]::Zero); $b=[U]::GetCurrentThreadId(); [void][U]::AttachThreadInput($b,$a,$true); [void][U]::SetForegroundWindow($h); [void][U]::AttachThreadInput($b,$a,$false); Start-Sleep -Milliseconds 400; [U]::GetForegroundWindow() -eq $h`);
  if (voice && front !== "True") throw new Error("Could not bring Claude to the front");
  // A rehearsal types and then erases, so it must never start on top of someone's draft: Claude's send button is orange when the box holds text.
  if (voice) {
    const px = execFileSync("ffmpeg", ["-v", "error", "-f", "gdigrab", "-draw_mouse", "0", "-offset_x", X + W / 2, "-offset_y", Y + 120, "-video_size", `${W / 2}x${H - 120}`, "-i", "desktop", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e7 });
    let orange = 0; for (let i = 0; i < px.length; i += 3) if (px[i] > 170 && px[i + 1] < 130 && px[i + 2] < 100) orange++;
    if (orange > 60) throw new Error("The chat box already has text in it. Send or clear it first; nothing was typed.");
  }
  film = spawn("ffmpeg", ["-v", "error", "-y", "-f", "gdigrab", "-framerate", "30", "-draw_mouse", "0", "-offset_x", X, "-offset_y", Y, "-video_size", `${W}x${H}`, "-i", "desktop", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", strip], { stdio: ["pipe", "inherit", "inherit"] });
  await sleep(1500); let at, sound = voice, ev;
  if (voice) {
    const t = (await (await fetch("http://127.0.0.1:9340/json")).json()).find(p => p.url.endsWith("bar.html")), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const w = {}; ws.onmessage = e => { const m = JSON.parse(e.data); w[m.id]?.(m.result.result?.value); }; ev = x => new Promise(r => { w[++n] = r; ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression: x, awaitPromise: true, returnByValue: true } })); });
    await ev("start()"); await until("the microphone", () => ev("!!rec && rec.n > 0"), 5000); at = Date.now() - 100; await sleep(fs.statSync(voice).size / 32 + 700); console.log("Recognised:", await ev("rec.live"));
  } else {
    console.log(`\nFilming. Click into Claude's chat box, HOLD ${mine.hotkey || "Right Ctrl"}, say your lines, then let go. (Up to 3 minutes.)\n`);
    const line = await until("your dictation", () => { try { return JSON.parse(fs.readFileSync(path.join(dir, "history.jsonl"), "utf8").trim().split("\n").filter(l => l.includes('"audio"')).at(-1)); } catch {} }, 180000);
    at = Date.parse(line.at) + 120; sound = path.join(dir, "audio", line.id + ".wav"); console.log("You said:", line.text); await sleep(1500);
  }
  const quit = Date.now(); film.stdin.write("q"); await new Promise(r => film.on("exit", r)); film = null;
  if (ev) { await ev("cancel()"); await sleep(1200); }
  const secs = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", strip]), begin = Math.max(0, secs - (quit - at) / 1000 - 1.3), cut = strip.replace("strip", "cut");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", begin.toFixed(2), "-i", strip, "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", cut]);
  const r = spawnSync("python", [path.join(root, "demo/make_video.py"), cut, sound, (secs - (quit - at) / 1000 - begin).toFixed(2), out, "--link", opt("link", "")], { stdio: "inherit" }); if (r.status) throw new Error("Could not make the video");
  console.log("Done:", out + ".mp4", "and", out + ".gif");
} catch (e) { console.log(e.message); process.exitCode = 1; film?.stdin.write("q"); }
finally { app?.kill(); }

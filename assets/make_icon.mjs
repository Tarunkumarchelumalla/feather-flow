// Turns icon.svg and the simpler ui/icon.svg into app.ico with every size Windows uses. Needs Microsoft Edge. node assets/make_icon.mjs
import { execFileSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { pathToFileURL } from "node:url";
const here = import.meta.dirname, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icon-")), big = fs.readFileSync(path.join(here, "icon.svg"), "utf8"), small = fs.readFileSync(path.join(here, "../ui/icon.svg"), "utf8");
const parts = [16, 20, 24, 32, 40, 48, 64, 128, 256].map(size => {
  const html = path.join(tmp, size + ".html"), png = path.join(tmp, size + ".png");
  fs.writeFileSync(html, `<style>body{margin:0;background:transparent;overflow:hidden}svg{display:block;width:${size}px;height:${size}px}</style>${size < 64 ? small : big}`);
  execFileSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", ["--headless=old", `--user-data-dir=${path.join(tmp, "p")}`, "--hide-scrollbars", "--default-background-color=00000000", `--window-size=${size},${size}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: "ignore" });
  const b = fs.readFileSync(png); if (b.readUInt32BE(16) !== size || b.readUInt32BE(20) !== size) throw new Error(`${size}: got ${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`); return { size, b };
});
const head = Buffer.alloc(6 + 16 * parts.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(parts.length, 4); let at = head.length;
parts.forEach(({ size, b }, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = size & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
fs.writeFileSync(path.join(here, "app.ico"), Buffer.concat([head, ...parts.map(p => p.b)])); fs.copyFileSync(path.join(tmp, "256.png"), path.join(here, "icon.png")); fs.rmSync(tmp, { recursive: true, force: true }); console.log("app.ico:", parts.map(p => p.size).join(", "));

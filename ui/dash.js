const $ = id => document.getElementById(id), host = window.chrome.webview, send = m => host.postMessage(m);
let seen = false, items = new Map(), S = {}, shown = 200, toastT;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const icon = n => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#i-" + n); s.append(u); return s; };
const tool = (name, label, onclick) => { const b = el("button", { title: label, onclick }, icon(name)); b.setAttribute("aria-label", label); return b; };
const nth = (e, n) => { e.style.setProperty("--n", n); return e; }, bars5 = () => el("span", { className: "bars" }, ...[1, 2, 3, 4, 5].map(() => el("i")));
const appName = a => a ? a[0].toUpperCase() + a.slice(1) : "Unknown app", still = matchMedia("(prefers-reduced-motion: reduce)");
// A figure that has changed counts up to its new value.
const figures = {};
function count(key, to, unit = "") {
  const b = el("b", { textContent: num(to) + unit }), from = figures[key] || 0; figures[key] = to;
  if (from !== to && !still.matches) { const t0 = performance.now(), go = t => { const p = Math.min(1, (t - t0) / 700); b.textContent = num(Math.round(from + (to - from) * (1 - (1 - p) ** 4))) + unit; if (p < 1 && b.isConnected) requestAnimationFrame(go); }; requestAnimationFrame(go); }
  return b;
}
const wordsOf = t => t.match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}]+)*/gu) || [];
const dayKey = d => d.toLocaleDateString("en-CA"), num = n => n.toLocaleString("en-IN");
const sorted = () => [...items.values()].sort((a, b) => a.at < b.at ? 1 : -1);
function toast(t) { $("toast").textContent = t; $("toast").className = "show"; clearTimeout(toastT); toastT = setTimeout(() => $("toast").className = "", 4000); }
function inRange() {
  const n = +$("range").value, q = $("q").value.trim().toLowerCase(), from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - n + 1);
  return sorted().filter(i => (!n || new Date(i.at) >= from) && (!q || i.text.toLowerCase().includes(q)));
}
function drawStats() {
  const days = new Map(); let words = 0, secs = 0;
  for (const i of items.values()) { const n = wordsOf(i.text).length, k = dayKey(new Date(i.at)); words += n; secs += i.secs; days.set(k, (days.get(k) || 0) + n); }
  const d = new Date(); let streak = 0; if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
  const saved = Math.max(0, Math.round(words / 40 - secs / 60));
  $("stats").replaceChildren(...[["today", days.get(dayKey(new Date())) || 0, "words today"], ["total", words, "words in total"], ["wpm", secs ? Math.round(words / (secs / 60)) : 0, "words a minute"], ["saved", saved, "saved over typing", " min"], ["streak", streak, streak === 1 ? "day in a row" : "days in a row"]].map(([k, n, s, u]) => el("div", { title: k === "saved" ? "Compared with typing at 40 words a minute" : "" }, count(k, n, u), el("span", { textContent: s }))));
  const last = [...Array(14)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - 13 + i); return x; }), max = Math.max(1, ...last.map(x => days.get(dayKey(x)) || 0));
  const total = last.reduce((n, x) => n + (days.get(dayKey(x)) || 0), 0), rest = `${num(total)} in the last 14 days`; $("dayinfo").textContent = rest; $("days").setAttribute("aria-label", "Words per day: " + rest);
  $("days").replaceChildren(...last.map((x, k) => {
    const n = days.get(dayKey(x)) || 0, bar = nth(el("i", { className: n ? "" : "none" }), Math.abs(k - 6.5)); bar.style.height = n / max * 96 + "%";
    return el("div", { className: k === 13 ? "now" : "", onpointerenter: () => $("dayinfo").textContent = `${num(n)} on ${x.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}`, onpointerleave: () => $("dayinfo").textContent = rest }, bar, String(x.getDate()));
  }));
}
const STOP = new Set("the a an and or but if so to of in on at for from with by as is are was were be been am do does did have has had i i'm i've me my you your it it's its this that that's these those we our they them he she his her not no yes can could will would should just like then than there here what which who when how all also about into out up get go है हैं था थी थे हो ही भी तो और या का की के को से में पर ने कि यह ये वह वो मैं हम तुम आप मेरा मेरी मेरे एक नहीं कर रहा रही रहे इस उस कुछ जो क्या अब गया लिए".split(" "));
function drawInsights() {
  const w = new Map(), a = new Map();
  for (const i of items.values()) { const ws = wordsOf(i.text); const from = appName(i.app); a.set(from, (a.get(from) || 0) + ws.length); for (const x of ws) { const k = x.toLowerCase().replace(/’/g, "'"); if (k.length > 1 && !STOP.has(k)) w.set(k, (w.get(k) || 0) + 1); } }
  const list = (m, unit, size) => { const top = [...m].sort((p, q) => q[1] - p[1]).slice(0, size); return top.length ? top.map(([k, n], i) => { const bar = nth(el("i"), i); bar.style.width = n / top[0][1] * 100 + "%"; return el("li", {}, el("b", { textContent: k }), el("span", { textContent: num(n) + unit }), bar); }) : [el("li", { className: "none", textContent: "Shows up after your first dictation" })]; };
  $("top").replaceChildren(...list(w, "", 10)); $("apps").replaceChildren(...list(a, " words", 10));
}
const dayName = d => { const k = dayKey(d), y = new Date(); if (k === dayKey(y)) return "Today"; y.setDate(y.getDate() - 1); return k === dayKey(y) ? "Yesterday" : d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }); };
let fresh = null;   // the dictation that has just been finished writes itself in
function drawList() {
  const all = inRange(), out = []; let day = "";
  for (const i of all.slice(0, shown)) {
    const d = new Date(i.at), name = dayName(d);
    if (name !== day) out.push(nth(el("div", { className: "day", textContent: day = name }), out.length));
    const copy = tool("copy", "Copy", () => { send({ cmd: "copy", text: i.text }); copy.replaceChildren(icon("done")); setTimeout(() => copy.replaceChildren(icon("copy")), 1400); }), acts = el("div", { className: "acts" }, copy);
    if (i.audio) acts.append(tool("play", "Play recording", () => send({ cmd: "play", id: i.id })));
    const del = tool("delete", "Delete"); del.onclick = () => { if (del.dataset.sure) send({ cmd: "delete", id: i.id }); else { del.dataset.sure = 1; del.className = "sure"; del.textContent = "Delete for good?"; setTimeout(() => { delete del.dataset.sure; del.className = ""; del.replaceChildren(icon("delete")); }, 3000); } };
    acts.append(del);
    const p = el("p", { dir: "auto" }), isFresh = i.id === fresh && !still.matches;
    if (isFresh) p.append(...i.text.split(/(?<=\s)/).map((w, n) => nth(el("span", { textContent: w }), Math.min(n, 40)))); else p.textContent = i.text;
    out.push(nth(el("div", { className: "item" + (isFresh ? " fresh" : "") }, el("time", { textContent: d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) }), el("div", {}, p, el("small", { textContent: [i.app && appName(i.app), Math.max(1, Math.round(i.secs)) + " sec"].filter(Boolean).join(", ") })), acts), out.length));
  }
  if (all.length > shown) out.push(el("button", { className: "more", textContent: `Show ${num(Math.min(200, all.length - shown))} more`, onclick: () => { shown += 200; drawList(); } }));
  if (!all.length) out.push(items.size ? el("div", { className: "empty" }, el("b", { textContent: "Nothing matches" }), "Try another word or a longer time range.") : el("div", { className: "empty" }, bars5(), el("b", { textContent: "Say something" }), `Click into any text box, ${S.mode === "hold" ? "hold" : "press"} ${S.hotkey} and speak.`));
  $("list").replaceChildren(...out);
}
function drawWords() {
  const w = S.words || [];
  $("wordlist").replaceChildren(...(w.length ? w.map((w, n) => el("div", { className: "word" }, el("span", {}, w.write, ...(w.say ? [el("small", { textContent: `when it hears "${w.say}"` })] : [])), tool("close", "Remove", () => set("words", S.words.filter((_, k) => k !== n))))) : [el("div", { className: "empty" }, el("b", { textContent: "No words yet" }), "Start with your own name, or a term it keeps getting wrong.")]));
}
const draw = () => { drawStats(); drawInsights(); drawList(); };
function set(key, value) { S[key] = value; send({ cmd: "set", key, value }); if (key === "words") drawWords(); if (key === "mode") { drawKey(); drawList(); } }
function drawKey() {
  const k = el("kbd", { textContent: S.hotkey }), hold = S.mode === "hold"; $("pick").textContent = S.hotkey; $("pick").parentNode.classList.remove("picking");
  $("picktitle").textContent = hold ? "Hold it, speak, let go" : "Press it, speak, press again"; $("keyhint").textContent = "Click the key to choose another key or mouse button.";
  $("tip").replaceChildren(...(hold ? ["Hold ", k, " in any text box and speak."] : ["Press ", k, " in any text box and speak. Press again to finish."]));
  document.querySelectorAll("[data-seg]").forEach(g => { g.classList.toggle("b", S[g.dataset.seg] === g.lastElementChild.value); g.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", b.value === S[g.dataset.seg])); });
}
// The button picker: waits for one key, key combination or mouse button.
let picking = false;
// Keys you type with can't be the button on their own. Everything else can: function, number pad, navigation, media and extra keys.
const TYPING = v => (v >= 48 && v <= 90) || [8, 9, 13, 32, 37, 38, 39, 40, 46].includes(v) || (v >= 186 && v <= 222) || v === 226;
const KEYNAMES = { 19: "Pause", 20: "Caps Lock", 32: "Space", 45: "Insert", 93: "Menu key", 145: "Scroll Lock", 163: "Right Ctrl", 165: "Right Alt" };
let mod = 0;  // right Ctrl or right Alt being held: it becomes the button if released on its own
function endPick(msg) { picking = false; mod = 0; drawKey(); if (msg) send(msg); }
$("pick").onclick = () => { if (picking) return; picking = true; $("pick").textContent = "…"; $("pick").parentNode.classList.add("picking"); $("picktitle").textContent = "Press your button now"; $("keyhint").textContent = "A key or a mouse side button. Esc to cancel."; send({ cmd: "capture" }); };
addEventListener("keydown", e => {
  if (!picking) return; e.preventDefault(); e.stopPropagation();
  const v = e.keyCode; if (v === 27) return endPick({ cmd: "endcapture" });
  if (e.repeat) return;
  if ([16, 17, 18, 91, 92].includes(v)) { mod = e.location === 2 && v === 17 ? 163 : e.location === 2 && v === 18 ? 165 : 0; return; }
  mod = 0;
  if (e.metaKey) return toast("Windows key combinations are reserved. Try another button.");
  if (!v || v === 255 || v === 229) return toast("Windows can't identify that key. Try another one.");
  if (TYPING(v) && !e.ctrlKey && !e.altKey) return toast("You need that key for typing. Try F8, right Ctrl, or add Ctrl or Alt.");
  if (v === 20) return endPick({ cmd: "hotkey", vk: 20, mod: 0, label: "Caps Lock" });
  if (S.mode === "hold" && (e.ctrlKey || e.altKey)) toast("Works, but with a combination your words appear only after you let go. A single key types live.");
  const name = KEYNAMES[v] || (/^Key|^Digit/.test(e.code) ? e.code.replace(/^Key|^Digit/, "") : e.code || e.key);
  endPick({ cmd: "hotkey", vk: v, mod: (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.shiftKey ? 4 : 0), label: [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", name].filter(Boolean).join("+") });
}, true);
addEventListener("keyup", e => {
  if (!picking || !mod) return; e.preventDefault(); endPick({ cmd: "hotkey", vk: mod, mod: 0, label: KEYNAMES[mod] });
}, true);
addEventListener("mousedown", e => {
  if (!picking || ![1, 3, 4].includes(e.button)) return; e.preventDefault();
  endPick({ cmd: "hotkey", mod: 0, vk: { 1: 4, 3: 5, 4: 6 }[e.button], label: { 1: "Middle mouse button", 3: "Mouse back button", 4: "Mouse forward button" }[e.button] });
}, true);
addEventListener("blur", () => { if (picking) endPick({ cmd: "endcapture" }); });
function markdown() {
  const all = inRange().reverse(); let day = "", s = "";
  for (const i of all) { const d = new Date(i.at), k = dayKey(d); if (k !== day) s += `\n## ${day = k}\n\n`; s += `- **${d.toTimeString().slice(0, 5)}${i.app ? " (" + i.app + ")" : ""}** ${i.text}\n`; }
  return { n: all.length, s };
}
$("claude").onclick = () => { const { n, s } = markdown(); if (!n) return toast("No dictations to copy"); send({ cmd: "copy", text: `Below are my own voice dictations: thoughts, prompts and notes, in order, with the time and the app I was in. They come from speech recognition, so allow for small errors.\n\nPlease:\n1. Summarise what I was thinking about and working on.\n2. Group it into themes, and show how my thinking changed.\n3. List decisions, open questions and tasks I mentioned.\n4. Point out patterns in how I think and in the prompts I give.\n${s}` }); toast(`Copied ${num(n)} ${n === 1 ? "dictation" : "dictations"}. Paste into Claude.`); };
$("export").onclick = () => { const { n, s } = markdown(); if (!n) return toast("No dictations to export"); send({ cmd: "export", name: `feather-flow-${dayKey(new Date())}.md`, text: "# My dictations\n" + s }); };
$("q").oninput = $("range").onchange = () => { shown = 200; drawList(); };
$("rec").onclick = () => send({ cmd: "toggle" }); $("quit").onclick = () => send({ cmd: "quit" }); $("open").onclick = () => send({ cmd: "folder" });
$("addword").onsubmit = e => { e.preventDefault(); const write = $("write").value.trim(), say = $("say").value.trim(); if (!write) return; set("words", [...(S.words || []), { write, say }]); e.target.reset(); $("write").focus(); };
let enterT; function enter(section) { clearTimeout(enterT); document.querySelectorAll(".enter").forEach(x => x.classList.remove("enter")); section.classList.add("enter"); enterT = setTimeout(() => section.classList.remove("enter"), 1500); }
document.querySelectorAll("nav button").forEach((b, n) => b.onclick = () => {
  if (b.classList.contains("sel")) return; $("glide").style.translate = `0 ${n * 40}px`; document.querySelector("main").scrollTop = 0;
  document.querySelectorAll("nav button").forEach(x => x.classList.toggle("sel", x === b)); document.querySelectorAll("section").forEach(s => s.hidden = s.id !== b.dataset.tab); enter($(b.dataset.tab));
});
document.querySelectorAll("[data-seg] button").forEach(b => b.onclick = () => set(b.parentNode.dataset.seg, b.value));
document.querySelectorAll("[data-set]").forEach(c => c.onchange = () => set(c.dataset.set, c.type === "checkbox" ? c.checked : c.value));
host.addEventListener("message", e => {
  const m = e.data;
  if (m.cmd === "state") {
    items = new Map(m.items.map(i => [i.id, i])); S = m.settings; $("folder").textContent = m.folder; drawKey();
    document.querySelectorAll("[data-set]").forEach(c => c.type === "checkbox" ? c.checked = !!S[c.dataset.set] : c.value = S[c.dataset.set]);
    draw(); drawWords(); if (!seen) { seen = true; enter($("history")); }
  } else if (m.cmd === "item") { items.set(m.item.id, m.item); fresh = m.item.id; draw(); fresh = null; }
  else if (m.cmd === "recording") { $("rec").classList.toggle("recording", m.on); $("rec").lastChild.textContent = m.on ? "Finish" : "Start dictation"; }
  else if (m.cmd === "audio") new Audio("data:audio/wav;base64," + m.wav).play();
  else if (m.cmd === "toast") toast(m.text);
});
// The window's title bar takes the side colour, so the frame reads as one surface.
const dark = matchMedia("(prefers-color-scheme: dark)"), theme = () => send({ cmd: "theme", dark: dark.matches, back: dark.matches ? 0x191113 : 0xf4f0f1 }); dark.onchange = theme; theme();
send({ cmd: "hello" });

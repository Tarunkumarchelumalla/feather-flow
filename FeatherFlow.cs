// Feather Flow: dictate into any Windows app. UI and speech engine run in WebView2 (ui/), this file does the Windows parts.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Dict = System.Collections.Generic.Dictionary<string, object>;

static class Win {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] p, int size);
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size = 40)] struct INPUT { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KEYBDINPUT ki; }

  // For buttons Windows can't register as a shortcut: mouse buttons (middle 4, side 5 and 6), Caps Lock, right Ctrl and
  // right Alt. Only installed while one of them is chosen, reacts to that button alone, records nothing else, and hides it
  // from other apps so a side button doesn't also go Back in the browser.
  delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc p, IntPtr mod, uint thread);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  static HookProc proc; static IntPtr hook;
  public static void Unhook() { if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  public static void CapsOff() { if (Control.IsKeyLocked(Keys.CapsLock)) { keybd_event(0x14, 0x3A, 0, IntPtr.Zero); keybd_event(0x14, 0x3A, 2, IntPtr.Zero); } }
  public static bool NeedsHook(int vk) { return vk <= 6 || vk == 0x14 || vk == 0xA3 || vk == 0xA5; }
  public static bool HookKey(int vk, Action<bool> pressed) {
    Unhook(); bool held = false;
    proc = (code, w, l) => {
      if (code >= 0 && Marshal.ReadInt32(l) == vk) {
        bool down = (int)w == 0x100 || (int)w == 0x104;
        if (!down && !held) return CallNextHookEx(hook, code, w, l);  // see HookMouse
        if (down != held) { held = down; pressed(down); }  // ignores auto-repeat
        return (IntPtr)1;
      }
      return CallNextHookEx(hook, code, w, l);
    };
    hook = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0);
    return hook != IntPtr.Zero;
  }
  public static bool HookMouse(int vk, Action<bool> pressed) {
    Unhook(); bool held = false;
    proc = (code, w, l) => {
      int msg = (int)w;
      if (code >= 0 && (msg == 0x207 || msg == 0x208 || msg == 0x20B || msg == 0x20C)) {
        int b = msg <= 0x208 ? 4 : 4 + (Marshal.ReadInt32(l, 8) >> 16);
        bool down = msg == 0x207 || msg == 0x20B;
        // Hide a release only if its press was hidden too. Otherwise Windows believes the button is still held and sends
        // every click to the window it was pressed in, so nothing else can be clicked.
        if (b == vk && (down || held)) { held = down; pressed(down); return (IntPtr)1; }
      }
      return CallNextHookEx(hook, code, w, l);
    };
    hook = SetWindowsHookEx(14, proc, GetModuleHandle(null), 0);
    return hook != IntPtr.Zero;
  }

  // Lets a window's black areas show what is behind it, so the page can draw soft edges and shadows.
  [StructLayout(LayoutKind.Sequential)] struct BLUR { public uint flags; public bool enable; public IntPtr region; public bool max; }
  [DllImport("dwmapi.dll")] static extern int DwmEnableBlurBehindWindow(IntPtr h, ref BLUR b);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int size);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  public static void SeeThrough(IntPtr h) { var b = new BLUR { flags = 3, enable = true, region = CreateRectRgn(0, 0, -1, -1) }; DwmEnableBlurBehindWindow(h, ref b); DeleteObject(b.region); }
  // Title bar in the page's own colour (Windows 11; ignored on 10). Colours are 0xBBGGRR.
  public static void TitleBar(IntPtr h, bool dark, int back) { int d = dark ? 1 : 0; DwmSetWindowAttribute(h, 20, ref d, 4); DwmSetWindowAttribute(h, 35, ref back, 4); DwmSetWindowAttribute(h, 34, ref back, 4); }

  // Scale of the screen at a point: 1 at 100%, 1.25 at 125%. Screens can differ, and it can change while the app runs.
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point p, uint flags);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int type, out uint x, out uint y);
  public static float Scale(Point at) { uint x, y; try { return GetDpiForMonitor(MonitorFromPoint(at, 2), 0, out x, out y) == 0 ? x / 96f : 1; } catch { return 1; } }

  public static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
  public static bool ModifiersDown() { return Down(0x10) || Down(0x11) || Down(0x12) || Down(0x5B) || Down(0x5C); }
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  // Deletes `back` characters, then types s. Characters are sent directly, so the clipboard is never touched. Line breaks
  // become spaces: dictation never presses Enter.
  public static bool Type(int back, string s) {
    s = s.Replace("\r", "").Replace('\n', ' ');
    var a = new List<INPUT>();
    for (int i = 0; i < back + s.Length; i++)
      for (uint up = 0; up < 2; up++)
        a.Add(new INPUT { type = 1, ki = i < back ? new KEYBDINPUT { vk = 8, scan = 0x0E, flags = up * 2 } : new KEYBDINPUT { scan = s[i - back], flags = 4 | (up * 2) } });
    for (int at = 0; at < a.Count; at += 100) {
      var part = a.Skip(at).Take(100).ToArray();
      if (SendInput((uint)part.Length, part, 40) != part.Length) return false;
    }
    return true;
  }
}

// Keeps the text box equal to what has been recognised so far, correcting earlier words when the engine changes its mind.
// It only ever deletes characters it typed itself: as soon as the user clicks, types or switches window, everything typed
// up to then is left alone and only new words are added.
class LiveText {
  string want = "", typed = ""; int skip; bool done, lead; IntPtr place;
  readonly bool[] was = new bool[256];
  public bool Active;
  public void Begin() { want = typed = ""; skip = 0; done = lead = false; place = IntPtr.Zero; Active = true; Touched(0, false); }
  public void Set(string text, bool finished) { want = text; done = finished; }
  static string[] Words(string s) { return s.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries); }
  public void LetGo(bool sameWindow) { if (typed == "") return; skip += Words(typed).Length; lead = sameWindow; typed = ""; }
  public void SkipAll() { skip = Words(want).Length; typed = ""; lead = false; if (done) Active = false; }
  // Has the user pressed any key or mouse button since the last look? Only yes or no: which key is not kept.
  public bool Touched(int hotkey, bool mouseOnBar) {
    bool hit = false;
    for (int vk = 1; vk < 255; vk++) {
      if (vk == hotkey || vk == 0xE7 || (vk >= 0x10 && vk <= 0x12) || (vk >= 0xA0 && vk <= 0xA5) || vk == 0x5B || vk == 0x5C) continue;
      short st = Win.GetAsyncKeyState(vk); bool mouse = vk <= 6 && vk != 3, down = (st & 0x8000) != 0;
      if (((down && !was[vk]) || (mouse && (st & 1) != 0)) && !(mouse && mouseOnBar)) hit = true;
      was[vk] = down;
    }
    return hit;
  }
  // Returns false if the app refused the typing.
  public bool Sync(IntPtr window) {
    if (window != place) { if (place != IntPtr.Zero) LetGo(false); place = window; }
    string here = string.Join(" ", Words(want).Skip(skip));
    if (here != "") here = (lead ? " " : "") + here + (done ? " " : "");
    if (here != typed) {
      int same = 0; while (same < here.Length && same < typed.Length && here[same] == typed[same]) same++;
      if (same > 0 && char.IsHighSurrogate(typed[same - 1])) same--;
      int back = typed.Skip(same).Count(c => !char.IsLowSurrogate(c));
      typed = here;
      if (!Win.Type(back, here.Substring(same))) { Active = false; return false; }
    }
    if (done) Active = false;
    return true;
  }
}

// History is one JSON object per line. A dictation is re-appended as it grows (last line with an id wins), so a crash
// loses nothing already recognised; the file is compacted at startup.
class Store {
  public readonly string Dir, AudioDir;
  readonly string file, settingsFile;
  readonly JavaScriptSerializer js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  public readonly Dictionary<string, Dict> Items = new Dictionary<string, Dict>();
  public Dict Settings;
  public Store() {
    Dir = Environment.GetEnvironmentVariable("FLOW_DATA");
    if (string.IsNullOrEmpty(Dir)) Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Feather Flow Data");
    AudioDir = Path.Combine(Dir, "audio");
    Directory.CreateDirectory(AudioDir);
    file = Path.Combine(Dir, "history.jsonl"); settingsFile = Path.Combine(Dir, "settings.json");
    int lines = 0, bad = 0;
    if (File.Exists(file)) foreach (var l in File.ReadAllLines(file)) {
      if (l.Trim() == "") continue;
      lines++;
      try { var d = js.Deserialize<Dict>(l); Items[(string)d["id"]] = d; } catch { bad++; }
    }
    if (bad > 0) File.Copy(file, file + ".damaged-" + DateTime.Now.ToString("yyyyMMddHHmmss"));  // never drop unreadable lines silently
    if (lines != Items.Count) Rewrite();
    Settings = new Dict { { "lang", "auto" }, { "hotkey", "Right Ctrl" }, { "hotkeyMod", 0 }, { "hotkeyVk", 0xA3 }, { "mode", "hold" }, { "type", true }, { "live", true }, { "fillers", true }, { "audio", false }, { "words", new object[0] }, { "lastLang", "en" } };
    if (File.Exists(settingsFile)) try { foreach (var k in js.Deserialize<Dict>(File.ReadAllText(settingsFile))) Settings[k.Key] = k.Value; }
      catch { File.Copy(settingsFile, settingsFile + ".damaged", true); }
    if (Convert.ToInt32(Settings["hotkeyVk"]) == 0xA3) Settings["hotkey"] = "Right Ctrl";  // the first version saved only a name; it had no single-key buttons
  }
  void Replace(string path, string text) {
    string tmp = path + ".tmp";
    File.WriteAllText(tmp, text, new UTF8Encoding(false));
    if (File.Exists(path)) File.Replace(tmp, path, null); else File.Move(tmp, path);
  }
  void Rewrite() { Replace(file, string.Concat(Items.Values.OrderBy(d => (string)d["at"], StringComparer.Ordinal).Select(d => js.Serialize(d) + "\n"))); }
  public void Put(Dict d) { Items[(string)d["id"]] = d; File.AppendAllText(file, js.Serialize(d) + "\n", new UTF8Encoding(false)); }
  public string AudioPath(string id) { return Path.Combine(AudioDir, new string(id.Where(c => char.IsLetterOrDigit(c) || c == '-').ToArray()) + ".wav"); }
  public void Remove(string id) { if (Items.Remove(id)) Rewrite(); if (File.Exists(AudioPath(id))) File.Delete(AudioPath(id)); }
  public void SaveSettings() { Replace(settingsFile, js.Serialize(Settings)); }
  public bool On(string k) { return Settings.ContainsKey(k) && Settings[k] is bool && (bool)Settings[k]; }
}

// Serves ui/ and models/ to our own windows only (this computer, read-only). The headers allow multi-threaded WebAssembly.
class Server {
  readonly HttpListener l; readonly string root; public readonly string Url;
  public Server(string root) {
    this.root = root;
    for (int port = 47615; ; port++) {
      try { l = new HttpListener(); Url = "http://localhost:" + port + "/"; l.Prefixes.Add(Url); l.Start(); break; }
      catch (HttpListenerException) { if (port > 47640) throw; }
    }
    new Thread(() => { while (l.IsListening) try { var c = l.GetContext(); ThreadPool.QueueUserWorkItem(_ => Serve(c)); } catch { } }) { IsBackground = true }.Start();
  }
  void Serve(HttpListenerContext c) {
    try {
      string p = c.Request.Url.AbsolutePath.TrimStart('/'), name = Path.GetFileName(p);
      string f = Path.Combine(root, p.StartsWith("models/") ? "models" : "ui", name), e = Path.GetExtension(f);
      var r = c.Response;
      r.Headers["Cross-Origin-Opener-Policy"] = "same-origin"; r.Headers["Cross-Origin-Embedder-Policy"] = "require-corp";
      r.Headers["Cross-Origin-Resource-Policy"] = "same-origin"; r.Headers["Cache-Control"] = "no-store";
      r.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; media-src data:; frame-ancestors 'none'";
      if (name == "" || !File.Exists(f)) { r.StatusCode = 404; r.Close(); return; }
      r.ContentType = e == ".html" ? "text/html; charset=utf-8" : e == ".js" ? "text/javascript; charset=utf-8" : e == ".css" ? "text/css; charset=utf-8" : e == ".svg" ? "image/svg+xml" : e == ".woff2" ? "font/woff2" : e == ".wasm" ? "application/wasm" : "application/octet-stream";
      using (var s = File.OpenRead(f)) { r.ContentLength64 = s.Length; s.CopyTo(r.OutputStream); }
      r.Close();
    } catch { }
  }
}

class WebForm : Form {
  public readonly WebView2 View = new WebView2 { Dock = DockStyle.Fill };
  static readonly JavaScriptSerializer js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  protected readonly App app; readonly string page; bool ready;
  public WebForm(App app, string page) { this.app = app; this.page = page; Controls.Add(View); Icon = app.Icon; AutoScaleMode = AutoScaleMode.None; }
  public async Task Start(CoreWebView2Environment env) {
    await View.EnsureCoreWebView2Async(env);
    var c = View.CoreWebView2;
    c.Settings.AreDefaultContextMenusEnabled = false; c.Settings.IsStatusBarEnabled = false; c.Settings.IsZoomControlEnabled = false; c.Settings.AreBrowserAcceleratorKeysEnabled = false;
    c.Settings.AreDevToolsEnabled = app.Test;
    c.PermissionRequested += (s, e) => e.State = e.PermissionKind == CoreWebView2PermissionKind.Microphone && e.Uri.StartsWith(app.Url) ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
    c.NavigationStarting += (s, e) => { if (!e.Uri.StartsWith(app.Url)) e.Cancel = true; };
    c.NewWindowRequested += (s, e) => e.Handled = true;
    c.WebMessageReceived += (s, e) => {
      var m = js.Deserialize<Dict>(e.WebMessageAsJson);
      ready = true;
      try { app.Handle(this, m); } catch (Exception x) { Send(new Dict { { "cmd", "toast" }, { "text", x.Message } }); app.Log(x.ToString()); }
    };
    c.Navigate(app.Url + page);
  }
  public void Send(Dict d) { if (ready) View.CoreWebView2.PostWebMessageAsJson(js.Serialize(d)); }
}

// The floating bar. It never takes keyboard focus, so the text box you were in stays active. The window is see-through and
// keeps one size; the page draws and animates the pill at its bottom centre. The window's region is cut to the pill plus its
// shadow, so clicks anywhere else always reach what is underneath.
class Bar : WebForm {
  public Action HotkeyPressed = delegate { };
  const int WW = 560, WH = 120, Under = 28;
  int cw = 60, ch = 24;
  float K = 1;  // scale of the screen the pill is on
  public Bar(App app) : base(app, "bar.html") {
    Text = "Feather Flow bar"; FormBorderStyle = FormBorderStyle.None; TopMost = true; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual;
    BackColor = View.BackColor = Color.Black; View.DefaultBackgroundColor = Color.Transparent;
    Place(); Hit(cw, ch);
  }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Win.SeeThrough(Handle); }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80 | 0x8; return p; } }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x21) { m.Result = (IntPtr)3; return; }  // WM_MOUSEACTIVATE -> MA_NOACTIVATE
    if (m.Msg == 0x312) HotkeyPressed();
    base.WndProc(ref m);
    if (m.Msg == 0x7E && IsHandleCreated) BeginInvoke(new Action(() => { Place(); Hit(cw, ch); }));  // a screen was added, removed or resized: stay visible
    if (m.Msg == 0x2E0) {  // moved to a screen with another scale: same pill, same spot, new size
      float was = K; K = (m.WParam.ToInt32() & 0xFFFF) / 96f; int cx = Left + Width / 2, by = Bottom - (int)(Under * was), W = (int)(WW * K), H = (int)(WH * K);
      Bounds = new Rectangle(cx - W / 2, by - H + (int)(Under * K), W, H); Hit(cw, ch); grab = new Point((int)(grab.X * K / was), (int)(grab.Y * K / was));
    }
  }
  protected override void OnFormClosing(FormClosingEventArgs e) { if (e.CloseReason == CloseReason.UserClosing && !app.Quitting) e.Cancel = true; base.OnFormClosing(e); }
  // Position is kept as the pill's centre-x and bottom edge.
  void Place() {
    var area = Screen.PrimaryScreen.WorkingArea; K = Win.Scale(new Point(area.Left + 50, area.Top + 50));
    int x = area.Left + area.Width / 2, y = area.Bottom - (int)(14 * K);
    object bx, by;
    if (app.Store.Settings.TryGetValue("barX", out bx) && app.Store.Settings.TryGetValue("barY", out by)) {
      int sx = Convert.ToInt32(bx), sy = Convert.ToInt32(by);
      if (Screen.AllScreens.Any(s => s.Bounds.Contains(sx, sy - 10))) { x = sx; y = sy; }
    }
    area = Screen.FromPoint(new Point(x, y - 10)).WorkingArea;
    K = Win.Scale(new Point(x, y - 10)); int W = (int)(WW * K), H = (int)(WH * K), half = (int)(150 * K);
    x = Math.Max(area.Left + half, Math.Min(x, area.Right - half)); y = Math.Max(area.Top + (int)(60 * K), Math.Min(y, area.Bottom - (int)(6 * K)));
    Bounds = new Rectangle(x - W / 2, y - H + (int)(Under * K), W, H);
  }
  Rectangle Pill(int grow) {
    int w = (int)((cw + grow * 2) * K), h = (int)((ch + grow * 2) * K);
    return new Rectangle((Width - w) / 2, Height - (int)((Under - grow) * K) - h, w, h);
  }
  public void Hit(int w, int h) {
    cw = Math.Min(w, WW - 40); ch = h; var r = Pill(ch >= 44 ? 27 : 18);  // room for the shadow and, while speaking, the plume
    int d = Math.Min(r.Height, r.Width);
    using (var g = new GraphicsPath()) { g.AddArc(r.X, r.Y, d, d, 90, 180); g.AddArc(r.Right - d, r.Y, d, d, 270, 180); g.CloseFigure(); var old = Region; Region = new Region(g); if (old != null) old.Dispose(); }
  }
  public bool Contains(Point screen) { var r = Pill(0); r.Offset(Location); return r.Contains(screen); }
  void SavePlace() { app.Store.Settings["barX"] = Left + Width / 2; app.Store.Settings["barY"] = Bottom - (int)(Under * K); app.Store.SaveSettings(); Place(); }
  // The bar follows the pointer only while the left button is really down; it never captures the mouse.
  bool dragging, moved; Point grab;
  public void Drag() { if (!Win.Down(1)) return; dragging = true; moved = false; grab = new Point(Cursor.Position.X - Left, Cursor.Position.Y - Top); }
  public void FollowDrag() {
    if (!dragging) return;
    if (!Win.Down(1)) { dragging = false; if (moved) SavePlace(); return; }
    var to = new Point(Cursor.Position.X - grab.X, Cursor.Position.Y - grab.Y);
    if (moved || Math.Abs(to.X - Left) + Math.Abs(to.Y - Top) > 4) { moved = true; Location = to; }
  }
}

class Dash : WebForm {
  public Dash(App app) : base(app, "dash.html") {
    Text = "Feather Flow"; StartPosition = FormStartPosition.Manual;
    var a = Screen.PrimaryScreen.WorkingArea; float k = Win.Scale(new Point(a.Left + 50, a.Top + 50));
    Size = new Size(Math.Min((int)(1120 * k), a.Width), Math.Min((int)(780 * k), a.Height)); MinimumSize = new Size((int)(720 * k), (int)(520 * k));
    Location = new Point(a.Left + (a.Width - Width) / 2, a.Top + (a.Height - Height) / 2);
  }
  protected override void WndProc(ref Message m) {
    base.WndProc(ref m);
    if (m.Msg == 0x2E0) { float k = (m.WParam.ToInt32() & 0xFFFF) / 96f; var r = new int[4]; System.Runtime.InteropServices.Marshal.Copy(m.LParam, r, 0, 4); MinimumSize = new Size((int)(720 * k), (int)(520 * k)); Bounds = Rectangle.FromLTRB(r[0], r[1], r[2], r[3]); }
  }
  protected override void OnFormClosing(FormClosingEventArgs e) { if (e.CloseReason == CloseReason.UserClosing && !app.Quitting) { e.Cancel = true; Hide(); } base.OnFormClosing(e); }
}

class App : ApplicationContext {
  public readonly Store Store = new Store();
  public readonly Icon Icon; public string Url { get { return server.Url; } }
  public bool Quitting; public readonly bool Test = Environment.GetEnvironmentVariable("FLOW_TEST") == "1";
  IntPtr intruder; readonly long testTarget;  // tests only: refuse to type anywhere except this window
  readonly Server server; readonly Bar bar; readonly Dash dash; readonly NotifyIcon tray;
  readonly uint me = (uint)Process.GetCurrentProcess().Id;
  readonly LiveText live = new LiveText();
  readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 30 };
  IntPtr target; bool recording, holdWatch, hookDown; int hotVk; DateTime pressed;

  public App() {
    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    long.TryParse(Environment.GetEnvironmentVariable("FLOW_TEST_TARGET"), out testTarget);
    server = new Server(AppDomain.CurrentDomain.BaseDirectory);
    bar = new Bar(this); dash = new Dash(this); bar.HotkeyPressed = OnHotkey;
    var menu = new ContextMenuStrip();
    menu.Items.Add("Open dashboard", null, (s, e) => ShowDash());
    menu.Items.Add("Start or stop dictation", null, (s, e) => Toggle());
    menu.Items.Add("Quit Feather Flow", null, (s, e) => Quit());
    tray = new NotifyIcon { Icon = Icon, Text = "Feather Flow", Visible = true, ContextMenuStrip = menu };
    tray.DoubleClick += (s, e) => ShowDash();
    tick.Tick += (s, e) => Tick(); tick.Start();
    var again = new EventWaitHandle(false, EventResetMode.AutoReset, Program.Name + ".show");
    var h = bar.Handle; var d = dash.Handle;
    new Thread(() => { while (true) { again.WaitOne(); try { bar.BeginInvoke((Action)Reopened); } catch { return; } } }) { IsBackground = true }.Start();
    Boot();
  }
  async void Boot() {
    try {
      string args = "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";
      if (Test) args += " " + Environment.GetEnvironmentVariable("FLOW_TEST_ARGS");
      var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Store.Dir, "browser"), new CoreWebView2EnvironmentOptions(args));
      bar.Show();
      await bar.Start(env); await dash.Start(env);
      ShowDash();
    } catch (Exception x) {
      Log(x.ToString());
      MessageBox.Show("Feather Flow could not start its window engine (Microsoft Edge WebView2).\n\n" + x.Message, "Feather Flow"); Quit();
    }
  }
  public void Log(string s) { try { File.AppendAllText(Path.Combine(Store.Dir, "errors.log"), DateTime.Now.ToString("s") + " " + s + "\n"); } catch { } }
  // Opening Feather Flow while it is running shows the dashboard, or, after an update, moves over to the new version.
  readonly DateTime version = File.GetLastWriteTimeUtc(Application.ExecutablePath);
  void Reopened() { if (!recording && File.GetLastWriteTimeUtc(Application.ExecutablePath) != version) Restart(); else ShowDash(); }
  void Restart() { Process.Start(new ProcessStartInfo(Application.ExecutablePath, "--after-update") { UseShellExecute = false }); Quit(); }
  void ShowDash() { dash.Show(); if (dash.WindowState == FormWindowState.Minimized) dash.WindowState = FormWindowState.Normal; dash.Activate(); }
  void Quit() { Quitting = true; tray.Visible = false; ClearHotkey(); Application.Exit(); }

  bool SetHotkey() {
    ClearHotkey();
    hotVk = Convert.ToInt32(Store.Settings["hotkeyVk"]);
    if (Win.NeedsHook(hotVk)) {
      Action<bool> f = down => { hookDown = down; if (down) bar.BeginInvoke((Action)OnHotkey); };
      return hotVk <= 6 ? Win.HookMouse(hotVk, f) : Win.HookKey(hotVk, f);
    }
    return Win.RegisterHotKey(bar.Handle, 1, Convert.ToUInt32(Store.Settings["hotkeyMod"]) | 0x4000, (uint)hotVk);
  }
  void ClearHotkey() { Win.UnregisterHotKey(bar.Handle, 1); Win.Unhook(); hookDown = false; }
  bool HotDown() { return Win.NeedsHook(hotVk) ? hookDown : Win.Down(hotVk); }
  void Toggle() { bar.Send(new Dict { { "cmd", "toggle" } }); }
  bool PushToTalk { get { return (string)Store.Settings["mode"] == "hold"; } }
  void OnHotkey() {
    if (!recording) { pressed = DateTime.Now; holdWatch = PushToTalk; Toggle(); }
    else if (!holdWatch) Toggle();
  }

  void Tick() {
    bar.FollowDrag();
    var f = Win.GetForegroundWindow();
    if (f != IntPtr.Zero && Win.Pid(f) != me) target = f;
    // Push to talk: letting go finishes. A quick accidental tap is thrown away.
    if (holdWatch && !HotDown()) { holdWatch = false; bar.Send(new Dict { { "cmd", (DateTime.Now - pressed).TotalMilliseconds < 250 ? "tap" : "stop" } }); }
    if (!live.Active) return;
    if (live.Touched(hotVk, bar.Contains(Cursor.Position))) { live.LetGo(true); if (Test) Log("test: a key or mouse button was pressed"); }
    if (Win.ModifiersDown()) return;  // typing while Ctrl is held would fire shortcuts
    if (f == dash.Handle) { live.SkipAll(); return; }  // speaking with the dashboard in front: save only
    if (f == IntPtr.Zero || Win.Pid(f) == me) { if (target != IntPtr.Zero && Win.IsWindow(target)) Win.SetForegroundWindow(target); return; }
    if (testTarget != 0 && f.ToInt64() != testTarget) { if (f != intruder) Log("test: another window is in front: " + AppName(f)); intruder = f; return; }
    intruder = IntPtr.Zero;
    if (!live.Sync(f)) bar.Send(new Dict { { "cmd", "toast" }, { "text", "This app blocked typing. Your words are saved in the dashboard." } });
  }
  string AppName(IntPtr h) { try { return Process.GetProcessById((int)Win.Pid(h)).ProcessName; } catch { return ""; } }
  Dict State() { return new Dict { { "cmd", "state" }, { "items", Store.Items.Values.ToArray() }, { "settings", Store.Settings }, { "folder", Store.Dir } }; }

  public void Handle(WebForm from, Dict m) {
    string cmd = (string)m["cmd"], id = m.ContainsKey("id") ? (string)m["id"] : null;
    switch (cmd) {
      case "hello":
        if (from == bar) { bool ok = SetHotkey(); from.Send(new Dict { { "cmd", "settings" }, { "settings", Store.Settings } }); if (!ok) HotkeyTaken(); }
        else from.Send(State());
        break;
      case "size": bar.Hit(Convert.ToInt32(m["w"]), Convert.ToInt32(m["h"])); break;
      case "theme": Win.TitleBar(dash.Handle, (bool)m["dark"], Convert.ToInt32(m["back"])); break;
      case "drag": bar.Drag(); break;
      case "top": bar.TopMost = false; bar.TopMost = true; break;
      case "dash": ShowDash(); break;
      case "toggle": Toggle(); break;
      case "recording": recording = (bool)m["on"]; if (recording && Store.On("type")) live.Begin(); dash.Send(new Dict { { "cmd", "recording" }, { "on", recording } }); break;
      case "live": live.Set((string)m["text"], (bool)m["done"]); break;
      case "log": Log((string)m["text"]); break;
      case "text": {  // recognised so far: save it
        Dict old; Store.Items.TryGetValue(id, out old);
        string app = old != null ? (string)old["app"] : AppName(Win.GetForegroundWindow() == dash.Handle ? dash.Handle : target);
        var d = new Dict { { "id", id }, { "at", m["at"] }, { "text", m["text"] }, { "lang", m["lang"] }, { "secs", m["secs"] }, { "app", app } };
        if (m.ContainsKey("wav") && m["wav"] != null) { File.WriteAllBytes(Store.AudioPath(id), Convert.FromBase64String((string)m["wav"])); d["audio"] = true; }
        Store.Put(d); dash.Send(new Dict { { "cmd", "item" }, { "item", d } });
        break;
      }
      case "lastLang": Store.Settings["lastLang"] = m["lang"]; Store.SaveSettings(); break;
      case "delete": Store.Remove(id); dash.Send(State()); break;
      case "play": from.Send(new Dict { { "cmd", "audio" }, { "id", id }, { "wav", Convert.ToBase64String(File.ReadAllBytes(Store.AudioPath(id))) } }); break;
      case "copy": Clipboard.SetText((string)m["text"]); break;
      case "folder": Process.Start("explorer.exe", "\"" + Store.Dir + "\""); break;
      case "export":
        using (var s = new SaveFileDialog { Filter = "Markdown|*.md", FileName = (string)m["name"] })
          if (s.ShowDialog(dash) == DialogResult.OK) { File.WriteAllText(s.FileName, (string)m["text"], new UTF8Encoding(false)); from.Send(new Dict { { "cmd", "toast" }, { "text", "Saved" } }); }
        break;
      case "quit": Quit(); break;
      case "capture": ClearHotkey(); break;  // the picker is waiting for a button
      case "endcapture": if (!SetHotkey()) HotkeyTaken(); break;
      case "hotkey": {
        var keys = new[] { "hotkey", "hotkeyMod", "hotkeyVk" }; var old = keys.Select(k => Store.Settings[k]).ToArray();
        Store.Settings["hotkey"] = m["label"]; Store.Settings["hotkeyMod"] = m["mod"]; Store.Settings["hotkeyVk"] = m["vk"];
        if (Convert.ToInt32(m["vk"]) == 0x14) Win.CapsOff();  // the key stops working as Caps Lock, so don't leave it on
        if (!SetHotkey()) { HotkeyTaken(); for (int i = 0; i < 3; i++) Store.Settings[keys[i]] = old[i]; SetHotkey(); }
        Store.SaveSettings(); dash.Send(State()); bar.Send(new Dict { { "cmd", "settings" }, { "settings", Store.Settings } });
        break;
      }
      case "set": {
        string k = (string)m["key"]; Store.Settings[k] = m["value"]; Store.SaveSettings();
        bar.Send(new Dict { { "cmd", "settings" }, { "settings", Store.Settings } });
        break;
      }
    }
  }
  void HotkeyTaken() {
    var t = new Dict { { "cmd", "toast" }, { "text", "Another app already uses " + Store.Settings["hotkey"] + ". Pick a different button in Settings." } };
    dash.Send(t); bar.Send(t);
  }
}

static class Program {
  public static readonly string Name = "FeatherFlow" + (Environment.GetEnvironmentVariable("FLOW_TEST") == "1" ? ".test" : "");
  [STAThread] static void Main(string[] args) {
    bool first;
    using (var one = new Mutex(true, Name, out first)) {
      if (!first && args.Contains("--after-update")) try { first = one.WaitOne(10000); } catch (AbandonedMutexException) { first = true; }
      if (!first) { try { EventWaitHandle.OpenExisting(Name + ".show").Set(); } catch { } return; }
      Application.EnableVisualStyles();
      Application.Run(new App());
    }
  }
}

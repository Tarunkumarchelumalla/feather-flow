# A plain text box standing in for "any other app". Writes its window handle and contents to files.
param($Dir, $Kind = 'box')
Add-Type -AssemblyName System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices;public class U{public struct R{public int l,t,r,b;}[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern short GetAsyncKeyState(int v);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr p);[DllImport("user32.dll")]public static extern bool AttachThreadInput(uint a,uint b,bool c);[DllImport("kernel32.dll")]public static extern uint GetCurrentThreadId();[DllImport("user32.dll")]public static extern IntPtr FindWindow(string c,string n);[DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,uint f,IntPtr e);[DllImport("user32.dll")]public static extern void mouse_event(uint f,int x,int y,uint d,IntPtr e);[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,int m,IntPtr w,IntPtr l);}'
Add-Type 'using System.Runtime.InteropServices;public class DP{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();}'; [void][DP]::SetProcessDPIAware()  # real pixels, also when Windows scales the screen
$f = New-Object Windows.Forms.Form; $f.Text='Feather Flow test target'; $f.Width=700; $f.Height=220; $f.TopMost=$true; $f.StartPosition='CenterScreen'
$t = New-Object Windows.Forms.TextBox; $t.Multiline=$true; $t.Dock='Fill'; $t.Font=New-Object Drawing.Font('Nirmala UI',13); $f.Controls.Add($t)
$t.Text = 'KEEP ME '; $t.SelectionStart = 99
if ($Kind -eq 'web') {
  Add-Type -Path "$PSScriptRoot\..\dist\FeatherFlow\Microsoft.Web.WebView2.Core.dll"; Add-Type -Path "$PSScriptRoot\..\dist\FeatherFlow\Microsoft.Web.WebView2.WinForms.dll"; $env:PATH += ";$PSScriptRoot\..\dist\FeatherFlow"
  $f.Controls.Remove($t); $p = New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties; $p.UserDataFolder = "$Dir\webtarget"
  $t = New-Object Microsoft.Web.WebView2.WinForms.WebView2; $t.CreationProperties = $p; $t.Dock = 'Fill'; $f.Controls.Add($t)
  $t.Add_CoreWebView2InitializationCompleted({ $t.CoreWebView2.NavigateToString('<body style="font:20px Nirmala UI"><div id=e contenteditable style="height:150px">KEEP ME&nbsp;</div><script>e.oninput=()=>document.title=e.textContent;onfocus=()=>{e.focus();getSelection().selectAllChildren(e);getSelection().collapseToEnd()};document.title=e.textContent</script>') })
  [void]$t.EnsureCoreWebView2Async($null)
}
$k = New-Object Windows.Forms.Timer; $k.Interval=60
$k.Add_Tick({
  [IO.File]::WriteAllText("$Dir\typed.txt",$(if ($Kind -eq "web") { [string]$t.CoreWebView2.DocumentTitle } else { $t.Text }))
  [IO.File]::WriteAllText("$Dir\focus.txt",[string]([U]::GetForegroundWindow() -eq $f.Handle))
  if (Test-Path "$Dir\focus.cmd") { Remove-Item "$Dir\focus.cmd"; $a=[U]::GetWindowThreadProcessId([U]::GetForegroundWindow(),[IntPtr]::Zero); $b=[U]::GetCurrentThreadId(); [void][U]::AttachThreadInput($b,$a,$true); [void][U]::SetForegroundWindow($f.Handle); [void][U]::AttachThreadInput($b,$a,$false); $f.Activate(); $t.Focus() }
  if (Test-Path "$Dir\hotkey.cmd") { Remove-Item "$Dir\hotkey.cmd"; [void][U]::PostMessage([U]::FindWindow([NullString]::Value,'Feather Flow bar'),0x312,[IntPtr]1,[IntPtr]::Zero) }
  if (Test-Path "$Dir\mouse.cmd") { $m=(Get-Content "$Dir\mouse.cmd") -split ' '; Remove-Item "$Dir\mouse.cmd"   # x y flag data [flag data ...]
    if ($m[0] -eq 'box') { $q=$t.PointToScreen((New-Object Drawing.Point 300,100)); $m[0]=$q.X; $m[1]=$q.Y }
    [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$m[0]),([int]$m[1])
    for ($i=2; $i -lt $m.Count; $i+=2) { if ($m[$i] -ne '0') { [U]::mouse_event([uint32]$m[$i],0,0,[uint32]$m[$i+1],[IntPtr]::Zero) } } ; [IO.File]::WriteAllText("$Dir\mouse.done",'1') }
  $r=New-Object U+R; [void][U]::GetWindowRect([U]::FindWindow([NullString]::Value,'Feather Flow bar'),[ref]$r)
  [IO.File]::WriteAllText("$Dir\state.txt",(@($r.l,$r.t,$r.r,$r.b,[int]([U]::GetAsyncKeyState(6) -lt 0),[int]$script:clicks) -join ' '))
  foreach ($s in 'down','up') { if (Test-Path "$Dir\$s.cmd") { $v=[int](Get-Content "$Dir\$s.cmd"); if ($v -eq 0) { continue }; Remove-Item "$Dir\$s.cmd"; $u=[int]($s -eq 'up')
    if ($v -gt 6) { [U]::keybd_event($v,0,2*$u+[int]($v -eq 163),[IntPtr]::Zero) } else {
      if (!$u) { $script:was=[Windows.Forms.Cursor]::Position; [Windows.Forms.Cursor]::Position=$t.PointToScreen((New-Object Drawing.Point 200,120)) }
      [U]::mouse_event(128*(1+$u),0,0,$v-4,[IntPtr]::Zero); if ($u) { [Windows.Forms.Cursor]::Position=$script:was } } } }
  if (Test-Path "$Dir\quit.cmd") { $f.Close() }
}); $k.Start()
$script:clicks=0; $t.Add_MouseDown({ if ($_.Button -eq 'Left') { $script:clicks++ }; if ($_.Button -like 'XButton*') { [IO.File]::WriteAllText("$Dir\leak.txt",'1') } })
$f.Add_Shown({ [IO.File]::WriteAllText("$Dir\hwnd.txt",[string]$f.Handle.ToInt64()) })
[void]$f.ShowDialog()

# Copies the built app to your user folder and adds a desktop icon. Your dictations live separately in "Feather Flow Data".
$ErrorActionPreference = 'Stop'
$to = Join-Path $env:USERPROFILE 'Feather Flow'
if ((Test-Path $to) -and -not (Test-Path "$to\FeatherFlow.exe")) { throw "$to already exists and isn't Feather Flow. Nothing was changed." }
New-Item -ItemType Directory -Force $to | Out-Null
$from = "$PSScriptRoot\dist\FeatherFlow"
Remove-Item "$to\FeatherFlow.old*.exe" -ErrorAction SilentlyContinue
foreach ($f in Get-ChildItem $from -Recurse -File) {
  $d = Join-Path $to $f.FullName.Substring((Resolve-Path $from).Path.Length + 1)
  if ((Test-Path $d) -and (Get-FileHash $d).Hash -eq (Get-FileHash $f.FullName).Hash) { continue }
  New-Item -ItemType Directory -Force (Split-Path $d) | Out-Null
  # A running copy can't be overwritten, but it can be renamed; it keeps working until it is closed.
  if ($f.Name -eq 'FeatherFlow.exe' -and (Test-Path $d)) { Rename-Item $d ("FeatherFlow.old{0}.exe" -f (Get-Random)) }
  Copy-Item $f.FullName $d -Force
}
$l = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Feather Flow.lnk'))
$l.TargetPath = "$to\FeatherFlow.exe"; $l.WorkingDirectory = $to; $l.Description = 'Dictate into any app'; $l.Save()
"Installed: $to`nIcon: $($l.FullName)"

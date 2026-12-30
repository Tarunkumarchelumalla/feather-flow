# Opening Feather Flow after an update must replace the running old copy by itself.
$t = Join-Path $PSScriptRoot 'run-update'; Remove-Item $t -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item "$PSScriptRoot\..\dist\FeatherFlow" "$t\app" -Recurse -Force -Container; New-Item -ItemType Directory -Force "$t\data" | Out-Null
$env:FLOW_TEST='1'; $env:FLOW_DATA="$t\data"; $env:FLOW_TEST_ARGS=''; Set-Content "$t\data\settings.json" '{"hotkeyMod":0,"hotkeyVk":121,"hotkey":"F10"}'
$exe = (Resolve-Path "$t\app\FeatherFlow.exe").Path; $a = Start-Process $exe -PassThru; Start-Sleep 4
$same = Start-Process $exe -PassThru; Start-Sleep 2; "reopen without update keeps the same copy: " + (-not $a.HasExited)
Rename-Item $exe 'FeatherFlow.old1.exe'; Copy-Item "$t\app\FeatherFlow.old1.exe" $exe; (Get-Item $exe).LastWriteTime = Get-Date
Start-Process $exe | Out-Null; Start-Sleep 6
$now = @(Get-Process FeatherFlow -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -and $_.Id -ne $a.Id }); "old copy closed: $($a.HasExited), new copies running: $($now.Count)"
"engine starts: " + (Get-Content "$t\data\errors.log").Count + " (expect 2)"; $now | Stop-Process; Start-Sleep 1; Remove-Item $t -Recurse -Force -ErrorAction SilentlyContinue

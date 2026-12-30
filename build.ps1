# Builds dist\FeatherFlow with the C# compiler that ships with Windows. Nothing to install.
# The first run downloads the speech models (71 MB) and the WebView2 library, and checks each file's fingerprint.
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; Set-Location $PSScriptRoot
[Net.ServicePointManager]::SecurityProtocol = 'Tls12'
New-Item -ItemType Directory -Force models, lib | Out-Null
function Test-Sha($File, $Sha) { (Test-Path $File) -and (Get-FileHash $File).Hash -eq $Sha }
$tinyasr = 'https://raw.githubusercontent.com/dkaraush/tinyasr/0b6d23a80ef621933a8845df752a714553279a56/models'
$models = [ordered]@{
  'en-ru-uk.tzf.gz'    = '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53'
  'hi-mr-ur.tzf.gz'    = '5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840'
  'silero_vad.onnx.gz' = '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13'
  'tinylid.bin.gz'     = '3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79' }
foreach ($f in $models.Keys) {
  if (Test-Sha "models\$f" $models[$f]) { continue }
  "Downloading $f"; Invoke-WebRequest -UseBasicParsing "$tinyasr/$f" -OutFile "models\$f"
  if (-not (Test-Sha "models\$f" $models[$f])) { Remove-Item "models\$f"; throw "$f does not match its expected fingerprint" }
}
$webview = [ordered]@{
  'lib/net462/Microsoft.Web.WebView2.Core.dll'     = '93698a7f03ad4eb61e011223bb705e3c1a2a8b8d0585208b0db3fb09c6367816'
  'lib/net462/Microsoft.Web.WebView2.WinForms.dll' = 'ef557532dbb4c668cb3a0d56b8aae45266ec7a2e175da6c20180abf9a97787e0'
  'runtimes/win-x64/native/WebView2Loader.dll'     = 'dd047a017443d2464760e48a135908e95a87d4b2a08e12e2b60ce54d94596044' }
if (@($webview.Keys | Where-Object { -not (Test-Sha "lib\$(Split-Path $_ -Leaf)" $webview[$_]) }).Count) {
  'Downloading WebView2'; Invoke-WebRequest -UseBasicParsing 'https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.4443.33' -OutFile lib\webview2.zip
  Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip = [IO.Compression.ZipFile]::OpenRead("$PSScriptRoot\lib\webview2.zip")
  foreach ($e in @($webview.Keys) + 'LICENSE.txt') { $name = Split-Path $e -Leaf; if ($name -eq 'LICENSE.txt') { $name = 'WebView2-LICENSE.txt' }; [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($e), "$PSScriptRoot\lib\$name", $true) }
  $zip.Dispose(); Remove-Item lib\webview2.zip
  foreach ($e in $webview.Keys) { if (-not (Test-Sha "lib\$(Split-Path $e -Leaf)" $webview[$e])) { throw "$e does not match its expected fingerprint" } }
}
$out = 'dist\FeatherFlow'; New-Item -ItemType Directory -Force "$out\ui","$out\models" | Out-Null
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/out:$out\FeatherFlow.exe" /win32icon:assets\app.ico /win32manifest:app.manifest /r:System.Web.Extensions.dll /r:lib\Microsoft.Web.WebView2.Core.dll /r:lib\Microsoft.Web.WebView2.WinForms.dll FeatherFlow.cs
if ($LASTEXITCODE) { exit 1 }
Copy-Item lib\* $out -Force; Copy-Item LICENSE, THIRD-PARTY.md $out -Force; Copy-Item ui\* "$out\ui" -Force
foreach ($f in 'en-ru-uk.tzf.gz','hi-mr-ur.tzf.gz','silero_vad.onnx.gz','tinylid.bin.gz') { Copy-Item "models\$f" "$out\models" -Force }
'{0:N1} MB in {1}' -f ((Get-ChildItem $out -Recurse -File | Measure-Object Length -Sum).Sum/1MB), $out

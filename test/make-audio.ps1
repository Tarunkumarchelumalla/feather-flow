# Makes the English test recordings with the built-in Windows voice.
Add-Type -AssemblyName System.Speech
$dir = Join-Path $PSScriptRoot 'audio'; New-Item -ItemType Directory -Force $dir | Out-Null
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
@{ en = 'I want to build a small dictation app. It should type what I say into any text box. Then I can review everything I was thinking this week.'
   long = 'I want this app to type every word while I am still talking because when I explain a long idea I do not stop for a breath and I still want to see the text appear in the box as I go on and on about the plan for the next version of the product'
}.GetEnumerator() | ForEach-Object { $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile("$dir\$($_.Key).wav", $format); $s.Speak($_.Value); $s.Dispose() }

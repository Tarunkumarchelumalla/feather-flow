# Feather Flow

Your own private, Whisper-style dictation for Windows. Hold a button, speak, and your words are typed live into whatever text box you're in: Claude, your browser, chat, notes.

![The floating pill while someone speaks: a white feather writes their voice as a line of gold ink](docs/demo.gif)

*The feather writes as you speak. Filmed on screen with a computer-generated voice.*

- **Private.** Speech is recognised on your PC. There is no account and no cloud.
- **Small.** 71 MB including the speech models. No GPU needed.
- **Live.** Words appear as you speak and are corrected in place.
- **English, Hindi and Hinglish.** Mixed speech comes out as you'd write it: "इसने हमें train, car और …".
- **Everything you said, in one place.** Searchable history, words per day, and one click to copy it all for Claude to summarise.

![The dashboard, with invented dictations](docs/dashboard.png)

## Install

1. Download the zip from the latest release and unzip it anywhere.
2. Run `FeatherFlow.exe`. The app isn't code-signed, so Windows may show a warning; choose *More info*, then *Run anyway*, or build it yourself below.
3. Click into a text box, hold **right Ctrl**, speak, and let go.

Needs 64-bit Windows 10 or 11 with Microsoft Edge WebView2, which most PCs already have.

## Use

- **Change the button** in Settings: a function key, right Ctrl, right Alt, Caps Lock, a number pad key, or a mouse side button. Key combinations work too, but then words appear only when you let go.
- **Press once to start, once to stop** instead of holding: Settings, *How it works*.
- **Dictionary:** add names it should listen for, or replacements such as "my email" for your address.
- Closing the window keeps the app running. Quit from the icon near the clock.

Dictations are saved unencrypted in `Feather Flow Data` in your user folder. Voice recordings are kept only if you turn that on.

## Limits

- It can't type into apps running as administrator.
- Hindi is written in Devanagari, not in Latin letters.
- Apps that autocorrect as you type, such as Word, can clash with live corrections. Turn off *Type word by word* there.
- Letting go in the middle of a word can garble that word.
- It uses about 470 MB of memory while open, most of it the browser engine.

## Build

Nothing to install: it uses the C# compiler included in Windows. The first build downloads the models and checks their fingerprints.

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
powershell -ExecutionPolicy Bypass -File install.ps1   # optional: copies it to your user folder with a desktop icon
```

`FeatherFlow.cs` handles the button, typing and storage. `ui/` holds the floating bar, the dashboard and the speech worker. `assets/` holds the feather icon and the scripts that draw it.

The tests drive the real app with real key and mouse events, so leave the PC alone while they run. They need Node 22 or newer:

```powershell
powershell -ExecutionPolicy Bypass -File test/make-audio.ps1
node test/ptt.mjs                                # push to talk
node test/live.mjs web test/audio/long.wav       # live typing without pauses
node test/clicks.mjs                             # the mouse keeps working
```

## Credits

The speech recognition is [TinyASR](https://github.com/dkaraush/tinyasr) by Telegram, used unchanged. This project is the app around it, not a new speech model. It isn't affiliated with Telegram, OpenAI, Anthropic or Wispr. Built with Claude Code.

MIT licensed. Third-party licences are in [THIRD-PARTY.md](THIRD-PARTY.md).

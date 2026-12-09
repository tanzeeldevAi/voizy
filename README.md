<div align="center">

<img src="assets/icon.png" width="96" alt="Voizy icon">

# Voizy

### Free voice typing app for Mac and Windows

**Speech to text that types while you talk, in any app.**<br>
English or Urdu, clean punctuation, and an Urdu to English switch.

[![Latest release](https://img.shields.io/github/v/release/tanzeeldevAi/voizy?label=download&color=4f8cff)](https://github.com/tanzeeldevAi/voizy/releases/latest)
[![Tests](https://github.com/tanzeeldevAi/voizy/actions/workflows/tests.yml/badge.svg)](https://github.com/tanzeeldevAi/voizy/actions/workflows/tests.yml)
![macOS 11+](https://img.shields.io/badge/macOS-11%2B-111?logo=apple&logoColor=white)
![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4)
![Price: free](https://img.shields.io/badge/price-free-30d158)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

[**Install**](#install-in-one-minute) · [Features](#features) · [Requirements](#requirements) · [How to use](#how-to-use) · [FAQ](#faq)

<img src="docs/images/hero.png" alt="Voizy voice typing: the island at the top of the screen is listening and the words appear in a chat box as they are spoken" width="100%">

</div>

## What is Voizy?

Voizy is a small voice typing app (voice to text, also called dictation). Press a shortcut, talk, and your words are typed wherever your cursor is: WhatsApp, Gmail, Slack, Word, ChatGPT, a code editor, anything with a text box. Words show up about a second after you say them, so you see it working while you speak.

It understands **English and Urdu**. Urdu is typed as Roman Urdu ("kal subah meeting rakh lo"), and one switch turns what you say in Urdu into clean English. It uses Whisper speech recognition on Groq's free plan, so it costs nothing to run.

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/icons/zap.svg" width="40" alt=""><br>
<b>Types live, word by word</b><br>
Text appears while you are still talking. If an early word was wrong, Voizy fixes it quietly at the next pause.
</td>
<td width="50%" valign="top">
<img src="docs/icons/message.svg" width="40" alt=""><br>
<b>Works in any app</b><br>
Chat, email, documents, browser, AI prompts, code. If there is a text cursor, Voizy can type there.
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/icons/languages.svg" width="40" alt=""><br>
<b>English and Urdu</b><br>
Urdu is typed in Roman Urdu, and English words you mix in stay in English. Never Urdu script.
</td>
<td valign="top">
<img src="docs/icons/sparkles.svg" width="40" alt=""><br>
<b>Urdu bolo, English likho</b><br>
Turn it on and speak Urdu. Voizy types the meaning in clean English, ready to send.
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/icons/eraser.svg" width="40" alt=""><br>
<b>Clean text, nothing added</b><br>
Removes um, aaa and repeated words, and fixes punctuation. It never answers you or adds words of its own.
</td>
<td valign="top">
<img src="docs/icons/book.svg" width="40" alt=""><br>
<b>Your names spelled right</b><br>
Add the names, brands and places you say often, and Voizy spells them your way.
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/icons/chart.svg" width="40" alt=""><br>
<b>Dashboard and history</b><br>
Words today and this month, time saved, speaking speed, streak, a 14-day chart and your last 200 dictations.
</td>
<td valign="top">
<img src="docs/icons/lock.svg" width="40" alt=""><br>
<b>Free and private</b><br>
Uses free keys from Groq (and optionally Google). Your keys, history and stats stay on your computer.
</td>
</tr>
</table>

## Requirements

<table>
<tr><th></th><th align="left">You need</th><th align="left">Details</th></tr>
<tr>
<td><img src="docs/icons/apple.svg" width="32" alt=""></td>
<td><b>A Mac</b></td>
<td>macOS 11 Big Sur or newer. Apple Silicon (M1, M2, M3, M4) and Intel both work.</td>
</tr>
<tr>
<td><img src="docs/icons/windows.svg" width="32" alt=""></td>
<td><b>or a Windows PC</b></td>
<td>Windows 10 or 11, 64-bit. No admin rights needed.</td>
</tr>
<tr>
<td><img src="docs/icons/mic.svg" width="32" alt=""></td>
<td><b>A microphone</b></td>
<td>The built-in mic, a headset or AirPods. You can pick which one in Settings.</td>
</tr>
<tr>
<td><img src="docs/icons/wifi.svg" width="32" alt=""></td>
<td><b>Internet</b></td>
<td>Speech is turned into text online, so Voizy does not work offline.</td>
</tr>
<tr>
<td><img src="docs/icons/key.svg" width="32" alt=""></td>
<td><b>A free Groq key</b></td>
<td>Required. Make one in a minute at <a href="https://console.groq.com/keys">console.groq.com/keys</a>.</td>
</tr>
<tr>
<td><img src="docs/icons/sparkles.svg" width="32" alt=""></td>
<td><b>A free Gemini key</b></td>
<td>Optional. Makes Urdu more accurate. Get it at <a href="https://aistudio.google.com/apikey">aistudio.google.com/apikey</a>.</td>
</tr>
<tr>
<td><img src="docs/icons/drive.svg" width="32" alt=""></td>
<td><b>About 100 MB</b></td>
<td>The download is 93 to 111 MB depending on your computer. Nothing else to install (no Node, no Python).</td>
</tr>
</table>

Not supported: macOS 10.15 or older, Windows 7 and 8, and 32-bit Windows. Windows on ARM is not tested yet.

## Install in one minute

Copy one line, paste it, press Enter. It downloads the right version for your computer, installs it and opens it. Run the same line later to update.

### <img src="docs/icons/apple.svg" width="28" alt="" align="top"> Mac

Open **Terminal** (press `Cmd + Space`, type *Terminal*, press Enter) and paste:

```bash
curl -fsSL https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.sh | bash
```

### <img src="docs/icons/windows.svg" width="28" alt="" align="top"> Windows

Open **PowerShell** (press the Windows key, type *PowerShell*, press Enter) and paste:

```powershell
irm https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.ps1 | iex
```

<details>
<summary>Using Command Prompt instead of PowerShell?</summary>

```bat
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.ps1 | iex"
```

</details>

<details>
<summary>Prefer to download the app yourself?</summary>

Go to the [latest release](https://github.com/tanzeeldevAi/voizy/releases/latest) and download the zip for your computer:

| Your computer | File |
|---|---|
| Mac with Apple chip (M1 to M4) | `Voizy-mac-arm64.zip` |
| Mac with Intel chip | `Voizy-mac-x64.zip` |
| Windows 10 or 11 | `Voizy-windows-x64.zip` |

- **Mac:** unzip it and drag `Voizy.app` into Applications. If macOS says it cannot check the app, open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. (The one-line installer does this for you.)
- **Windows:** unzip it anywhere and open `Voizy.exe`. If Windows shows "Windows protected your PC", click **More info → Run anyway**.

</details>

### First run: three steps

<table>
<tr>
<td align="center" width="33%" valign="top">
<img src="docs/icons/key.svg" width="40" alt=""><br>
<b>1. Paste your Groq key</b><br>
Voizy opens its dashboard. Go to <b>Settings</b>, paste the free key from <a href="https://console.groq.com/keys">console.groq.com/keys</a>.
</td>
<td align="center" width="33%" valign="top">
<img src="docs/icons/shield.svg" width="40" alt=""><br>
<b>2. Allow two permissions</b><br>
Mac only: allow <b>Microphone</b> and <b>Accessibility</b> (so Voizy can type) when asked. Windows asks for nothing.
</td>
<td align="center" width="33%" valign="top">
<img src="docs/icons/keyboard.svg" width="40" alt=""><br>
<b>3. Press the shortcut and talk</b><br>
Click into any text box, press the shortcut, speak, press it again. Done.
</td>
</tr>
</table>

## How to use

| To do this | Mac | Windows |
|---|---|---|
| Start talking | `Ctrl + Option + Space` | `Ctrl + Alt + Space` |
| Finish (type the rest) | Same shortcut again, or the ✓ on the island | Same shortcut again, or the ✓ |
| Cancel | `Esc` | `Esc` |
| Urdu to English on or off | Click **As spoken** on the island (it changes to **→ English**) | Same |
| Open the dashboard | Menu bar wave icon, or the chart button | Tray icon, or the chart button |

If you stop talking for 8 seconds, Voizy finishes by itself. Short thinking pauses do not stop it. The shortcut, the auto-stop, sounds and the island can all be changed in **Settings**.

### The island

A small black pill drops down at the top of the screen while Voizy works. It never takes focus, so your text lands in the app you were using.

<table>
<tr>
<td align="center" width="50%"><img src="docs/images/readme-island-listening.png" alt="Voizy island listening, typing as spoken" width="100%"><br><sub>Listening: a live wave, the timer and four buttons</sub></td>
<td align="center" width="50%"><img src="docs/images/readme-island-english.png" alt="Voizy island with Urdu to English switched on" width="100%"><br><sub>Urdu bolo, English likho switched on</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/images/readme-island-writing.png" alt="Voizy island writing the last words" width="100%"><br><sub>Writing the last words</sub></td>
<td align="center"><img src="docs/images/readme-island-done.png" alt="Voizy island done" width="100%"><br><sub>Done, the text is in your app</sub></td>
</tr>
</table>

## Screenshots

<table>
<tr>
<td width="50%"><img src="docs/images/dashboard-home.png" alt="Voizy dashboard with words today, time saved, speaking speed and a 14-day chart"></td>
<td width="50%"><img src="docs/images/dashboard-history.png" alt="Voizy history of recent dictations"></td>
</tr>
<tr>
<td align="center"><sub>Home: words, time saved, speed, streak</sub></td>
<td align="center"><sub>History: your last 200 dictations</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/dashboard-settings.png" alt="Voizy settings with the Groq and Gemini keys and the shortcut"></td>
<td width="50%"><img src="docs/images/dashboard-settings-talking.png" alt="Voizy settings for auto-stop, microphone, sounds and vocabulary"></td>
</tr>
<tr>
<td align="center"><sub>Settings: keys, shortcut, Urdu to English</sub></td>
<td align="center"><sub>Settings: auto-stop, mic, sounds, words to spell right</sub></td>
</tr>
</table>

## FAQ

<details>
<summary><b>Is Voizy really free?</b></summary>

Yes. The app is free and open source (MIT). It uses Groq's free plan for speech to text, and optionally Google's free Gemini plan. You make the keys yourself, so there is no subscription.
</details>

<details>
<summary><b>Is it a free alternative to Wispr Flow or Superwhisper?</b></summary>

It does the same core job: press a key, talk, and clean text appears in any app. Voizy is free, open source, runs on both Mac and Windows, and has Urdu and Roman Urdu built in.
</details>

<details>
<summary><b>Where does my voice go?</b></summary>

The audio of what you say is sent to Groq (and to Google Gemini, if you added that key) to turn it into text. Nothing is sent anywhere else. Your keys, history and stats are saved only on your computer. On Windows the keys are encrypted for your user account; on a Mac they are in a file only your account can read.
</details>

<details>
<summary><b>Does it work offline?</b></summary>

No. Speech recognition runs online, so you need an internet connection.
</details>

<details>
<summary><b>Can it type in Urdu script?</b></summary>

No, by design. Urdu is typed as Roman Urdu, or translated to English with the switch on.
</details>

<details>
<summary><b>How do I update?</b></summary>

Run the same install line again. Your keys, history and settings are kept.
</details>

## Troubleshooting

| Problem | Fix |
|---|---|
| Mac: the text is copied but not typed | Allow Voizy in **System Settings → Privacy & Security → Accessibility**. After an update, switch it off and on again. Until then, press `Cmd + V` to paste. |
| Nothing happens on the shortcut | Another app may use the same keys. Pick a different shortcut in **Settings**. |
| "The Groq API key was refused" | Make a new key at [console.groq.com/keys](https://console.groq.com/keys) and paste it again, with no spaces. |
| It does not hear me | Choose the right microphone in **Settings**. On a Mac, allow Voizy under **Privacy & Security → Microphone**. |

Still stuck? [Open an issue](https://github.com/tanzeeldevAi/voizy/issues) and say which system you are on.

## Uninstall

- **Mac:** quit Voizy from the menu bar, then delete `Voizy.app` from Applications. Its data is in `~/Library/Application Support/Voizy`.
- **Windows:** quit Voizy from the tray, then delete `%LOCALAPPDATA%\Programs\Voizy` and the Start menu entry. Its data is in `%APPDATA%\Voizy`.

## How it works

```
shortcut → island drops down, the mic opens, a chime says it is listening
  while you talk: the piece being spoken → Whisper turbo every ~1 s
                  → words two checks agree on are typed at once
  at each pause:  the piece → Gemini (Roman Urdu straight from the audio) and
                  Whisper large v3 + gpt-oss in parallel → the better one is
                  typed and early mistakes are fixed
  Urdu bolo, English likho: each piece is translated to English
shortcut again → last piece typed, your old clipboard is put back
```

Every change is tested on Windows Server 2022 and 2025, macOS 15 and the newest macOS on Apple Silicon, and macOS 15 on Intel. Every release is built on Mac (Apple chip and Intel) and Windows, each built app tests itself, and then it is installed with the commands above and tested again (see [`.github/workflows`](.github/workflows)).

## For developers

Built with Electron and Node.js. Needs [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm start          # run
npm test           # unit tests
npm run selftest   # the real app checks itself and prints a report
npm run shots      # screenshots into docs/images
node tools/package.js darwin arm64   # build the app (darwin arm64|x64, win32 x64) into dist/
```

Running from source without building: double-click `START.command` (Mac) or `START.bat` (Windows).

Icons in this README are from [Lucide](https://lucide.dev) (ISC) and [Simple Icons](https://simpleicons.org) (CC0).

---

<div align="center">
<sub>Made by Tanzeel · <a href="https://github.com/tanzeeldevAi">github.com/tanzeeldevAi</a> · MIT license</sub>
</div>

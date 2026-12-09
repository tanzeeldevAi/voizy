# Voizy: voice typing for Mac and Windows

Press a shortcut and talk. Voizy types **while you speak**, a few words at a time, wherever your cursor is: a chat box, an email, a prompt, a code editor, anything. Press the shortcut again to finish.

- **Live, word by word.** Words appear about a second after you say them. If a word typed early turns out wrong, Voizy quietly fixes it.
- **English or Urdu.** Urdu is typed as Roman Urdu ("kal subah meeting rakh lo"), with English words kept as they are.
- **Urdu bolo, English likho.** Flip one switch and Voizy translates what you say into clean English.
- **No fluff.** It removes um, aaa and repeats, fixes punctuation, and never "answers" your words or adds its own.
- **A small island at the top of the screen** shows that it is listening, with a live wave, a timer and four buttons: mode, cancel, done, dashboard.
- **A dashboard** with words today, this month and all time, time saved, speaking speed, streak and a 14-day chart.
- **Free.** It uses Groq's free models (and optionally Google's free Gemini) with your own free keys. Your history and stats stay on your computer.

![The island](docs/images/island-listening.png)
![Dashboard](docs/images/dashboard-home.png)

## Install

One line, nothing else needed. Run it again later to update.

**Mac** (Terminal):

```bash
curl -fsSL https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.sh | bash
```

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.ps1 | iex
```

**Windows** (Command Prompt):

```bat
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.ps1 | iex"
```

Or download the zip for your computer from the [latest release](https://github.com/tanzeeldevAi/voizy/releases/latest).

Then:

1. Get a free key at [console.groq.com/keys](https://console.groq.com/keys) and paste it in Voizy's Settings. A free Gemini key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) is optional and makes Urdu even more accurate.
2. On a Mac, allow **Microphone** and **Accessibility** for Voizy when asked (once).
3. Press **Ctrl + Option + Space** (Mac) or **Ctrl + Alt + Space** (Windows) anywhere. Press it again to finish, or Esc to cancel. The shortcut can be changed in Settings.

Your keys, history and stats stay on your computer.

## Works on

| System | Versions |
|---|---|
| macOS | 11 Big Sur or newer, Intel and Apple Silicon |
| Windows | 10 and 11, 64-bit (ARM PCs not tested yet) |

Older systems (macOS 10.15 or earlier, Windows 7/8) are not supported: the Electron version Voizy is built on no longer runs there.

Every change is tested on Windows Server 2022 and 2025, macOS 15 and the newest macOS on Apple Silicon, and macOS 15 on Intel. Every release is built on Mac (Apple chip and Intel) and Windows, each built app tests itself, and then it is installed with the commands above and tested again (see `.github/workflows`).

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

Urdu is never typed in Urdu script. The island never takes focus, so the app you were typing in stays in front and the text lands there.

## For developers

```bash
npm install
npm start          # run
npm test           # unit tests
npm run selftest   # the real app checks itself and prints a report
npm run shots      # screenshots into docs/images
node tools/package.js darwin arm64   # build the app (darwin arm64|x64, win32 x64) into dist/
```

Running from source without building: double-click `START.command` (Mac) or `START.bat` (Windows); needs [Node.js](https://nodejs.org).

Made by Tanzeel · [github.com/tanzeeldevAi](https://github.com/tanzeeldevAi)

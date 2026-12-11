# 🎬 Re:List (AnimeViewer)

<div align="center">

<img src="https://raw.githubusercontent.com/Re-List/AnimeViewerV3/main/frontend/public/logo.png" width="180" alt="Re:List Logo">

**A high-performance, ad-free desktop anime streaming and catalog player — local-first, no account required.**

[![Version](https://img.shields.io/badge/version-1.4.0-ff0080?style=for-the-badge)](https://github.com/Re-List/AnimeViewerV3/releases)
[![Version](https://img.shields.io/badge/Android-ff0080?style=for-the-badge)](https://github.com/Re-List/AnimeViewerV3/releases/download/v1.4.0/ReList-1.4.0-beta.apk)

[![Platform](https://img.shields.io/badge/platform-Windows%20x64%20%7C%20Android%20Beta-brightgreen.svg?style=for-the-badge)](https://github.com/Re-List/AnimeViewerV3/releases)
[![License](https://img.shields.io/badge/license-MIT-purple.svg?style=for-the-badge)](LICENSE)
[![React](https://img.shields.io/badge/React-19.0-61dafb.svg?style=for-the-badge&logo=react)](https://react.dev/)
[![Electron](https://img.shields.io/badge/Electron-Latest-47848F.svg?style=for-the-badge&logo=electron)](https://www.electronjs.org/)

[Features](#-key-features) • [Installation](#-installation) • [Architecture](#-architecture) • [Building from Source](#-building-from-source) • [Privacy](#-privacy--security)

</div>

---

## 🌟 Key Features

- **🍿 Watch 2Gether (no sign-in)**:
  - Create a room and share its invite link (`…/#/party/relist-xxxxxxx`) — whoever opens it lands on the same anime, episode and server.
  - Opening a room asks for a display name, which is what other members see beside your chat messages.
  - Built-in room chat with names and avatars, plus a live member list.
  - Server and sub/dub switches are announced in chat by name (e.g. "Alex switched the server to MegaPlay"), and starting an episode posts "Alex started playing EP 5".
  - Episode, server, subtitle and dub changes are published to the room instantly, and new members catch up to whatever is on screen.
  - Rooms run over a public peer-to-peer relay, so there is no Re:List server and nothing is stored; each person plays the video in their own player.
  - Leaving a room keeps it in your recent list on the Watch 2Gether page. The ✕ beside a recent room (or **Delete room** inside the room) removes it and resets the shared room, so reusing the code opens an empty room with no old anime, episode or chat.
  - The member list only counts people who are actually connected: each install has one member id and relay history older than 45 seconds is ignored, so reloading a room does not leave ghosts behind.
- **🪟 Theme-Aware Startup Screen**:
  - Each launch plays the Re:List wordmark animation with a hand-drawn garden of stems, leaves and roses that grows and withers.
  - The loading screen reads the active theme (including custom themes), so its background, lettering and flowers match what you picked.
  - Frameless window with its own minimize / maximize / close title bar; the app still opens fullscreen and `F11` toggles the title bar.
- **🗂️ Advanced Genre Discovery & Catalog**:
  - Full genre support with dedicated catalog exploration pages.
  - Interactive browse-by-genre grid directly on the home screen.
  - Optimized category loading speeds with instant in-memory client caching.
- **🔞 Mature Content & Age Control**:
  - Dedicated age limit toggle in settings (safely hidden by default for clean browsing).
  - Prominent 18+ content badges on collection and search tiles.
  - Smart external video network and search integration for unhosted titles.
- **⭐ 1-Click MyAnimeList & AniList Sync**:
  - Direct 1-click OAuth PKCE connection for MyAnimeList without needing your own developer Client ID.
  - Tokens and API calls stay on the local backend — never in the browser.
  - Automatic progress tracking when finishing episodes.
  - One-click full library import from MAL into your local Watch List.
  - On-demand Pause/Resume toggle for auto-sync, plus a reconnect banner when a session needs attention.
- **📅 Weekly Simulcast Broadcast Schedule**:
  - Browse airing schedules by day of the week with real-time countdown clocks for upcoming releases.
- **⚡ Next-Episode Pre-Buffering & Playback Controls**:
  - Hidden stream pre-caching ensures zero wait times when binge-watching series.
  - All 10 hosts available in Settings (MegaPlay, Megavid, Anixo, VidHawk, Flixera, TryEmbed, CineXtream, AniEmbed, NontonGo, Ani.pm).
  - After an episode ends, press `>` (ArrowRight) to jump to the next one.
- **🎨 Dynamic Theming Engine**:
  - 6 built-in presets: *Midnight Velvet*, *Cyber Neon*, *Crimson Eclipse*, *Emerald Abyss*, *Sakura Day*, and *Nordic Frost*.
  - Real-time custom 2-color gradient creator with persistent CSS variable styling.
- **🎮 Discord Rich Presence (RPC)**:
  - Dynamically broadcasts current anime title, episode number, and official poster artwork to your Discord profile.
- **🛡️ Built-in Ad-Shield**:
  - Electron window filters intercept and kill 100% of third-party streaming iframe ad redirects and popunders.
- **🔒 100% Offline Database, No Accounts**:
  - Watch history, favorites and settings live in a local SQLite file under `%APPDATA%`. There is no login, no profile and no Re:List account.
  - No external telemetry, tracking or account lock-in.

---

## 💻 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Wrapper** | Electron, Electron Builder, Electron Updater, Discord-RPC |
| **Frontend UI** | React 19, Vite, React Router v7, Lucide Icons, Vanilla CSS Variables |
| **Local Server** | Express 5, `node:sqlite` (built-in), Axios, CORS, Path-to-Regexp v8 |
| **Metadata Sources** | AniList GraphQL API, MyAnimeList v2 REST API |
| **Watch 2Gether** | Public ntfy.sh relay + browser messages (no Re:List server) |

---

## 🏗️ Architecture

- **`main.js`** — Electron main process: starts the Express backend, opens the frameless window, blocks popups/redirects, unblocks known embed hosts (`X-Frame-Options` / CSP `frame-ancestors`), injects the player `ended` bridge, and forwards window controls, Discord RPC and next-episode events.
- **`preload.js`** — the isolated bridge for window controls and IPC exposed to the React app.
- **`backend/`** — Express 5 API on `http://localhost:5000`: catalog/metadata proxying, MAL OAuth + sync, downloads, and SQLite storage (`node:sqlite`, no native build step).
- **`frontend/`** — React 19 + Vite app, code-split per route. Pages load lazily, and every page except the home shell is its own chunk.
- **Packaging** — `electron-builder` produces an NSIS installer from `dist-installer/`; `build.files` ships `main.js`, `preload.js`, `logo.ico`, `logo.png`, `terms.txt`, `backend/**/*` (excluding `backend/node_modules` and the local `database.sqlite`) and the built `frontend/dist`.

---

## 📦 Installation

### 🪟 Windows

1. Navigate to the [Latest Releases](https://github.com/Re-List/AnimeViewerV3/releases) page.
2. Download **`ReList-Setup-1.4.0.exe`**.
3. Run the installer, select your install destination, and launch Re:List.
4. Auto-updates will notify and install automatically on future releases.

### 📱 Android (Beta)

> ⚠️ **BETA VERSION:** The Android version 1.4.0 is currently in beta. You may encounter bugs, stability issues or incomplete features.

1. Download the Android APK for version 1.4.0 using the link below:

   **[⬇️ Download Re:List for Android (Beta)](https://github.com/Re-List/AnimeViewerV3/releases/download/v1.4.0/ReList-1.4.0-beta.apk)**

2. Install the downloaded APK on your Android device.
3. Launch Re:List and enjoy!

There is no sign-up and no sign-in: the app opens straight into the catalog, and Watch 2Gether rooms are joined with a link.

---

## 🛠️ Building from Source

### Prerequisites
- Windows x64 (the NSIS installer target needs a Windows host)
- [Node.js](https://nodejs.org/) (v18 or v20 LTS recommended)
- Git

### Setup & Run
```bash
# 1. Clone the repository
git clone https://github.com/Re-List/AnimeViewerV3.git
cd AnimeViewerV3

# 2. Install dependencies (root and frontend)
npm install
cd frontend && npm install && cd ..

# 3. Build the React frontend & start the application
npm start
```

`npm start` builds the frontend and launches Electron, which serves the app from the bundled backend at `http://localhost:5000`.

### Build the Windows Installer
```bash
npm run dist
```

This runs `vite build` in `frontend/` and then `electron-builder --win`, producing:

```
dist-installer\ReList-Setup-1.4.0.exe
```

Keep root `node_modules` installed when packaging — `backend/node_modules` is excluded from the installer, and `express`, `cors` and `axios` resolve from the root dependencies. The icon used for the exe lives in `logo.ico` and must contain a 256×256 image.

### Tests & Lint
```bash
cd backend && node --test test/app.test.js
cd frontend && npm run lint
```

---

## 🔒 Privacy & Security

- **No accounts, no sign-in.** The app never asks for an email, username or password, and there is no profile page.
- **Local-only data.** Watch list, history, downloads and settings are stored in SQLite at `%APPDATA%\AnimeViewer\database.sqlite` on your machine.
- **MyAnimeList is optional.** MAL tokens are kept on the local backend, not in browser storage, and only used when you connect that account yourself.
- **Watch 2Gether is relay-based.** Room state and chat go through a public relay (ntfy.sh) and are not archived; the room ends when everyone leaves, and anyone holding the invite link can join.
- **No telemetry.** The app sends nothing to the developer beyond the automatic update check against GitHub Releases.
- **Third-party embeds.** Video playback happens in the streaming hosts' own frames; the app only removes their frame-blocking headers inside the player window and blocks their popups and redirects.

---

## 📄 License

MIT — see [LICENSE](LICENSE).
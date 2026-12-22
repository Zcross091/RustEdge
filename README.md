# RustEdge

<p align="center">
  <a href="https://github.com/Zcross091/RustEdge"><img src="https://img.shields.io/badge/Lightweight%20Windows%20Browser-A%20RAM-Efficient%20Microsoft%20Edge%20Alternative-0078D4?style=flat-square" alt="Lightweight Windows browser and RAM-efficient Microsoft Edge alternative" /></a>
  <a href="https://github.com/Zcross091"><img src="https://img.shields.io/badge/GitHub-Zcross091-181717?style=flat-square&logo=github" alt="Zcross091 GitHub profile" /></a>
  <a href="https://github.com/Zcross091/RustEdge/releases"><img src="https://img.shields.io/github/v/release/Zcross091/RustEdge?style=flat-square&label=Release&sort=semver" alt="Latest RustEdge release" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Windows platform" />
  <img src="https://img.shields.io/badge/Android-WebView%20APK-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android WebView APK" />
  <img src="https://img.shields.io/badge/Engine-WebView2-0078D4?style=flat-square&logo=microsoftedge&logoColor=white" alt="Microsoft Edge WebView2" />
  <img src="https://img.shields.io/badge/Built%20with-Rust-orange?style=flat-square&logo=rust&logoColor=white" alt="Built with Rust" />
  <img src="https://img.shields.io/badge/Status-Alpha-orange?style=flat-square" alt="Alpha status" />
</p>

RustEdge is an open-source, lightweight browser for Windows built around a native Rust shell, Microsoft WebView2, and its own local Rust browsing engine. It aims to provide a lean, RAM-conscious alternative to Microsoft Edge while keeping the Fluent desktop experience, real internet and search-engine access, tracker-blocking privacy controls, and a simple single-executable distribution model.

> **Project status:** Alpha / developer preview. RustEdge is under active development and is not yet a production-ready replacement for an everyday browser. See [Limitations and Roadmap](#limitations-and-roadmap).

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Repository Layout](#repository-layout)
- [Requirements](#requirements)
- [Getting Started](#getting-started)
- [Memory and Resource Controls](#memory-and-resource-controls)
- [Privacy Shield Crate](#privacy-shield-crate)
- [Testing and Quality Checks](#testing-and-quality-checks)
- [CI and Releases](#ci-and-releases)
- [Limitations and Roadmap](#limitations-and-roadmap)
- [Licensing](#licensing)

## Overview

RustEdge combines four layers:

- **Native Windows shell (`crates/rustedge-app`)** — a Rust desktop application using `tao` for the window and `wry` for WebView2 integration.
- **Browsing engine (`crates/rustedge-engine`)** — a local loopback HTTP engine that fetches real web pages and DuckDuckGo results with `reqwest`, rewrites and sanitizes HTML/CSS with `lol_html`, proxies assets, injects no remote JavaScript, strips cookies/referrers, and enforces the privacy shield on every request.
- **Browser interface (`src/`)** — a React, TypeScript, Vite, and Tailwind CSS interface providing the tab strip, omnibox, vertical tabs, workspaces, split view, and privacy controls. It routes page content through the Rust engine.
- **Privacy library (`crates/privacy-shield`)** — a Rust library for EasyList-style network filtering, cosmetic CSS lookup, persistent per-site settings, and telemetry.
- **Android app (`android/`)** — a native Android WebView wrapper that packages the same embedded React UI as an installable APK, served through `WebViewAssetLoader`.

The production UI bundle in `dist/` is embedded into `RustEdge.exe` at compile time and served through the custom `rustedge://` protocol, so no external web server is required. The Android Gradle build syncs the same `dist/` bundle into the APK assets.

### Design Goals

- **Lower baseline memory usage** than a full-featured mainstream browser where practical.
- **Native Windows delivery** as a single executable with Rust at the core.
- **Privacy-first defaults** through an independent, testable ad and tracker filtering crate.
- **Clear, honest scope** with explicit limitations and a documented roadmap.

## Features

### Browser Shell

- Native Windows window with WebView2 rendering
- Embedded production UI served over `rustedge://`
- Built-in `rustedge://newtab` start page with working favorites
- Back, forward, reload, and split-screen controls
- Real web page and DuckDuckGo search loading through the local Rust engine
- Lightweight JavaScript heap reporting

### Interface

- Fluent/Mica-inspired dark browser chrome
- Pill omnibox with address and search normalization
- Vertical tabs and switchable workspaces
- Real favorites shortcuts
- Command palette (`Ctrl+K`)
- Privacy Shield controls with live engine telemetry
- Reader-mode and split-pane states

### Privacy Engine

- Local Rust engine (`127.0.0.1:47821-47830`) with `reqwest` + `rustls`, `lol_html`, and `encoding_rs`
- HTML sanitization: strips remote scripts, inline handlers, iframes, forms (except the engine search page), and tracking pixels
- All page links, images, stylesheets, fonts, and media are rewritten to engine-proxied URLs with an injected CSP
- Privacy Shield enforced on page requests, HTML subresources, and CSS-discovered assets
- Live DuckDuckGo HTML/Lite search rendered inside RustEdge's own privacy-preserving results page
- SSRF protection blocks localhost, private/link-local ranges, credentials in URLs, and unsafe redirects
- Per-process bearer token protects local telemetry/config APIs from other websites
- Adblock Plus/EasyList-style network rule matching via `adblock-rust`
- Per-site and global shield toggles persisted in `redb`
- Cosmetic CSS selector generation and reader mode
- Rule tester and telemetry panel backed by the live Rust engine

### Android App

- Native Android WebView container (API 24+)
- Same React browser UI bundled into APK assets via `WebViewAssetLoader`
- Full internet access for web pages and iframes
- Back-button history navigation and state restoration
- Built in CI with Gradle 8.9 and Android Gradle Plugin 8.5.2

## Architecture

```text
┌──────────────────────────── RustEdge.exe ─────────────────────────────┐
│                                                                       │
│  Rust host process (tao + wry)                                        │
│  ├─ Native window and event loop                                      │
│  ├─ WebView2 initialization and startup flags                         │
│  ├─ rustedge:// protocol → embedded dist/ bundle                      │
│  └─ Injects engine token + starts local engine                        │
│                                                                       │
│  rustedge-engine (localhost HTTP server in Rust)                      │
│  ├─ reqwest + rustls fetcher with SSRF/redirect guards                │
│  ├─ lol_html sanitizer + CSS/asset rewriter + CSP                     │
│  ├─ DuckDuckGo search page renderer                                   │
│  ├─ Config + telemetry APIs (token-protected)                         │
│  └─ privacy-shield → adblock-rust + redb + crossbeam-channel          │
│                                                                       │
│  WebView2 runtime                                                     │
│  └─ React UI (dist/)                                                  │
│     ├─ Tabs, workspaces, omnibox, split view                          │
│     ├─ Privacy Shield and telemetry panels                            │
│     └─ Content viewport → engine /page + /search documents            │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

The content viewport loads engine-rendered pages through the embedded web surface and listens for engine navigation metadata, while native WebView2 navigation and per-tab controllers remain on the roadmap.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Desktop shell | Rust 1.90, `tao`, `wry`, WebView2 |
| Browser UI | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide |
| Privacy crate | `adblock-rust`, `redb`, `crossbeam-channel`, `url`, `serde`, `thiserror` |
| Browsing engine | `reqwest` (rustls), `lol_html`, `tiny_http`, `encoding_rs`, `urlencoding` |
| Android app | Android SDK 34, WebView + `androidx.webkit`, Gradle 8.9, AGP 8.5.2 |
| Packaging | `include_dir` for embedding the Vite production bundle; Gradle asset sync for Android |
| CI | GitHub Actions (`ubuntu-latest` tests and Android build, `windows-latest` Windows release build) |

## Repository Layout

```text
RustEdge/
├── .github/workflows/build.yml     # Test and Windows release workflow
├── Cargo.toml                      # Rust workspace
├── crates/
│   ├── privacy-shield/             # Rust ad/tracker filtering library
│   │   ├── src/lib.rs
│   │   └── examples/check_url.rs
│   ├── rustedge-engine/            # Local Rust browsing/search/privacy engine
│   │   ├── Cargo.toml
│   │   └── src/{lib,rewrite,server}.rs
│   └── rustedge-app/               # Native Windows shell
│       ├── Cargo.toml
│       └── src/main.rs
├── android/                        # Android WebView wrapper (Gradle project)
│   ├── app/
│   │   ├── build.gradle
│   │   └── src/main/
│   │       ├── AndroidManifest.xml
│   │       ├── java/dev/rustedge/browser/MainActivity.java
│   │       └── res/
│   ├── gradle/wrapper/
│   ├── gradlew
│   └── settings.gradle
├── src/                            # React browser interface
│   ├── components/
│   ├── data/
│   ├── engine/
│   ├── types/
│   ├── App.tsx
│   └── index.css
├── dist/                           # Generated Vite bundle (embedded by Rust)
├── index.html
├── package.json
├── vite.config.ts
├── rust-toolchain.toml             # Pinned Rust 1.90.0 toolchain
└── README.md
```

## Requirements

### Windows desktop build

- Windows 10 or Windows 11 (x64)
- Microsoft Edge WebView2 Runtime
- Rust toolchain pinned by `rust-toolchain.toml` (`1.90.0`)
- Node.js 20+ and npm

### Android build

- Android SDK Platform 34 and Build-Tools 34.0.0
- JDK 17
- Node.js 20+ and npm
- Android 7.0+ (API 24) device or emulator for installation

## Getting Started

### 1. Install Web UI dependencies

```powershell
npm ci
```

### 2. Build the embedded UI

```powershell
npm run build
```

`dist/` must exist before compiling the Rust application because the bundle is embedded at compile time.

### 3. Run the desktop application

```powershell
cargo run -p rustedge-app --bin RustEdge
```

### 4. Build a release executable

```powershell
cargo build --release -p rustedge-app --bin RustEdge
```

The output binary is written to `target/release/RustEdge.exe`.

### 5. Build the Android APK

```powershell
npm ci
npm run build
cd android
./gradlew assembleDebug
```

The Gradle build syncs `dist/` into the APK assets automatically. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk` and is signed with the standard Android debug key.

On Windows, run `.\gradlew.bat assembleDebug` instead.

### Web UI Development

```powershell
npm run dev
```

This starts the Vite development server on port `3000`. After UI changes that should appear in the desktop or Android app, rerun `npm run build` and rebuild the target binary/APK.

## Memory and Resource Controls

RustEdge applies startup configuration to reduce avoidable WebView2 overhead:

- Disables background networking
- Disables component updates
- Disables domain reliability checks
- Disables browser synchronization
- Caps the disk cache
- Disables selected Edge-only integrations

The interface also polls `performance.memory` when available and displays JavaScript heap usage in the toolbar. Values may be unavailable for cross-origin content or unsupported contexts.

These settings reduce some overhead but do not provide full native process memory management. Working-set measurement and per-process lifecycle control are planned.

## Privacy Shield Crate

The `privacy-shield` crate is a standalone Rust library. Core capabilities include:

- Creating a thread-safe `PrivacyShield` from a `redb` database path and filter rule list
- Checking requests with `should_block_request` / `check_request`
- Runtime rule updates with `set_filter_rules`
- Persisting global and per-domain toggles with `set_global_enabled` and `set_site_enabled`
- Generating cosmetic hiding CSS with `cosmetic_css_for`
- Receiving `BlockedEvent` telemetry over a `crossbeam-channel`
- Normalizing user input with `normalize_url_input`

Run the standalone probe:

```powershell
cargo run -p privacy-shield --example check_url
```

> On desktop, `rustedge-engine` owns a `PrivacyShield` instance and enforces it on every page, HTML subresource, and CSS-discovered asset request. Native WebView2 request interception is not used; all page traffic goes through the local Rust engine instead. Android currently uses the direct WebView fallback without the Rust engine.

## Testing and Quality Checks

Run the full local verification suite before opening a pull request:

```powershell
npm run lint
npm run build
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- --deny warnings
cargo test --workspace
cargo check --workspace
```

## CI and Releases

The GitHub Actions workflow in `.github/workflows/build.yml` runs on pushes to any branch and on `v*` tags.

| Job | Runner | Purpose |
| --- | --- | --- |
| `test` | `ubuntu-latest` | Installs npm dependencies, lints/builds the UI, checks formatting, runs Clippy, and tests `privacy-shield` and `rustedge-engine` |
| `release-windows` | `windows-latest` | Builds the embedded UI and release `RustEdge.exe`, then attaches it to a GitHub Release on `v*` tags |
| `release-android` | `ubuntu-latest` | Builds the embedded UI and debug APK with Gradle, then attaches `RustEdge-android-v*.apk` to the same GitHub Release |

### Release Process

1. Update the workspace version in `Cargo.toml` and the Android `versionCode`/`versionName` in `android/app/build.gradle`.
2. Update the user-agent version string in `android/app/src/main/java/dev/rustedge/browser/MainActivity.java`.
3. Commit the version bump to `main`.
4. Create and push a tag:

```powershell
git tag v0.1.7
git push origin v0.1.7
```

The tag triggers the Windows and Android release jobs. The GitHub Release receives both `RustEdge.exe` and `RustEdge-android-v0.1.7.apk`.

## Limitations and Roadmap

RustEdge is an alpha-stage browser shell. Current known limitations:

- Engine-rendered pages intentionally strip remote JavaScript and forms, so JavaScript-heavy apps and logins are not fully interactive yet
- Media playback, canvas/WebGL apps, and streaming sites are limited or unsupported in the sanitized engine view
- Android currently falls back to direct WebView loading without the Rust engine or privacy filtering; cross-origin sites may refuse framing there
- No native multi-process tab controller or per-tab lifecycle cleanup
- No native downloads, popups, permissions, certificates, or file-dialog handling
- No persistent tab/session/profile storage, bookmarks, or history database
- No extension support
- Native WebView2 network interception is not used; filtering happens in the local Rust engine proxy
- Memory reporting relies on JavaScript heap data rather than native Windows process metrics
- No installer, code signing, auto-updater, crash reporting, or sandbox isolation
- Android APK is debug-signed by CI; Play Store/release signing, adaptive icons, native privacy interception, and Rust JNI integration are not yet implemented

Planned work is tracked toward:

1. Richer engine compatibility (forms, cookies jar opt-in, downloads, media) without weakening defaults
2. Native multi-tab controller integration and signed Android Rust JNI engine
3. Persistent sessions, history, downloads, and bookmarks
4. Native memory measurement and lifecycle controls
5. Signed Windows installer and Android release APK, updater, and crash reporting

## Licensing

RustEdge source code is licensed under the **Mozilla Public License 2.0 (MPL-2.0)**.

This repository does not bundle EasyList or EasyPrivacy files. Unit tests and examples use the original MPL-2.0 sample ruleset in `privacy-shield`. If EasyList or EasyPrivacy lists are loaded at runtime, note that they are distributed under GPLv3+ and CC BY-SA 3.0+ and must be handled according to their license terms and attribution requirements.

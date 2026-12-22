# RustEdge

<p align="center">
  <a href="https://github.com/Zcross091/RustEdge"><img src="https://img.shields.io/badge/Lightweight%20Windows%20Browser-A%20RAM-Efficient%20Microsoft%20Edge%20Alternative-0078D4?style=flat-square" alt="Lightweight Windows browser and RAM-efficient Microsoft Edge alternative" /></a>
  <a href="https://github.com/Zcross091"><img src="https://img.shields.io/badge/GitHub-Zcross091-181717?style=flat-square&logo=github" alt="Zcross091 GitHub profile" /></a>
  <a href="https://github.com/Zcross091/RustEdge/releases"><img src="https://img.shields.io/github/v/release/Zcross091/RustEdge?style=flat-square&label=Release&sort=semver" alt="Latest RustEdge release" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Windows platform" />
  <img src="https://img.shields.io/badge/Engine-WebView2-0078D4?style=flat-square&logo=microsoftedge&logoColor=white" alt="Microsoft Edge WebView2" />
  <img src="https://img.shields.io/badge/Built%20with-Rust-orange?style=flat-square&logo=rust&logoColor=white" alt="Built with Rust" />
  <img src="https://img.shields.io/badge/Status-Prototype-orange?style=flat-square" alt="Prototype status" />
</p>

RustEdge is an open-source **Rust browser for Windows** built with a native `tao` + `wry` shell, Microsoft WebView2, React, and a standalone privacy-filter Rust crate. It provides a lightweight browser interface for real web pages, vertical tabs, split-screen browsing, ad/tracker filtering, and low-memory WebView2 startup defaults.

## Table of Contents

- [Project Status](#project-status)
- [Features](#features)
- [Memory and Resource Controls](#memory-and-resource-controls)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Development Checks](#development-checks)
- [Remaining Work](#remaining-work)
- [Filter Lists and Licensing](#filter-lists-and licensing)

## Project Status

The project is a working desktop prototype rather than a production-ready browser engine replacement:

- Native Windows shell: **`tao` + `wry` + WebView2**
- Browser UI: **React 19, TypeScript, Vite, and Tailwind CSS**
- Privacy engine: **real Rust crate backed by `adblock-rust` and `redb`**
- Real web rendering: **WebView2 with an iframe-based content surface**
- Tab and workspace state: **local browser shell state**
- Memory controls: **startup Chromium flags plus lightweight JavaScript heap polling**
- Full native Chromium process management: **not yet implemented**

The current README no longer describes RustEdge as a Servo browser or a fully simulated mockup.

## Features

### Native Desktop Shell

- Windows native window built with Rust
- WebView2 rendering
- Embedded Vite build served through a local `rustedge://` protocol
- Standalone release assets; no separate React server required
- WebView2 startup arguments aimed at reducing background network activity and cache growth

### Browser Interface

- Fluent/Mica-inspired dark browser chrome
- Pill address bar
- Back, forward, reload, and split-screen controls
- Vertical tabs and workspaces
- Favorites/catalog shortcuts
- Browser command palette (`Ctrl+K`)
- Privacy Shield controls and telemetry UI
- Reader-mode and split-pane states

### Real Web Rendering

The active web viewport loads real internet pages inside the WebView2-based desktop shell. Navigation is implemented by the React content viewport, with back, forward, reload, URL, title, loading, and memory callbacks exposed to the browser chrome.

Some complex browser behavior remains at the browser-shell level rather than a native Chromium process level:

- iframe navigation cannot guarantee cross-origin URL/title access
- embedded pages may refuse framing because of `X-Frame-Options` or CSP
- downloads, popups, page permissions, extensions, profile isolation, and process cleanup need native WebView2 integration

### Privacy Shield

The `privacy-shield` Rust crate provides:

- Adblock Plus/EasyList-style network-rule matching
- Per-site and global toggle persistence
- Cosmetic CSS selector lookup
- Crossbeam telemetry events
- Local `redb` settings and disabled-site storage
- URL normalization and rule-kind classification

## Memory and Resource Controls

The Rust shell sets WebView2 additional browser arguments for the following optimizations:

- Disables background networking
- Disables component updates
- Disables domain reliability checks
- Disables browser synchronization
- Caps the disk cache
- Disables selected Edge-only integrations

The UI also polls available JavaScript heap information every three seconds. `performance.memory` is Chromium/WebView2-specific and may report `—` outside supported contexts or for cross-origin pages.

These measures reduce avoidable bloat but do not provide true process-level memory reclamation. Native production memory management requires WebView2 controller/process APIs and Windows process APIs.

## Repository Layout

```text
RustEdge/
├── Cargo.toml
├── Cargo.lock
├── rust-toolchain.toml
├── crates/
│   ├── privacy-shield/       # Rust ad/tracker filtering library
│   │   ├── src/lib.rs
│   │   └── examples/check_url.rs
│   └── rustedge-app/         # Native Windows shell
│       └── src/main.rs
├── src/                      # React browser UI
│   ├── App.tsx
│   ├── components/
│   ├── data/
│   ├── engine/
│   └── types/
├── dist/                     # Vite production bundle, embedded by Rust
├── package.json
├── index.html
└── vite.config.ts
```

## Requirements

- Windows 10 or Windows 11
- Rust stable with the toolchain pinned by `rust-toolchain.toml`
- Node.js and npm
- WebView2 Runtime

## Quick Start

### Install the Web UI dependencies

```powershell
npm ci
```

### Run the React UI in development mode

```powershell
npm run dev
```

### Build the embedded UI

```powershell
npm run build
```

### Check and run the Rust workspace

```powershell
cargo fmt --all -- --check
cargo check --workspace
cargo test --workspace
cargo run -p rustedge-app --bin RustEdge
```

For a release build:

```powershell
cargo build --release -p rustedge-app --bin RustEdge
```

The Rust build embeds the current `dist/` directory into the executable.

## Development Checks

```powershell
npm run lint
npm run build
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- --deny warnings
cargo test --workspace
cargo check --workspace
```

## Remaining Work

The following items are required before calling the project production-grade:

- Replace iframe content hosting with native WebView2 navigation and tab controllers
- Expose real cross-origin URL/title/loading state through WebView2 navigation events
- Handle multiple WebView2 processes and per-tab lifecycle cleanup
- Integrate privacy-shield into native network request interception
- Add persistent tab/profile/session storage
- Add native downloads, popups, permissions, certificates, and file dialogs
- Add bookmark and history databases
- Add extension support or an explicit unsupported-state policy
- Measure RSS/working-set memory by native Windows process APIs
- Add crash recovery and sandbox isolation
- Replace demo-filter telemetry with live network telemetry
- Add Windows installer, code signing, updater, and crash reporting

## Filter Lists and Licensing

This repository does not bundle EasyList or EasyPrivacy files directly. Unit tests and examples use the original MPL-2.0 sample ruleset included in `privacy-shield`.

EasyList and EasyPrivacy are distributed separately under GPLv3+ and CC BY-SA 3.0+; do not redistribute downloaded lists without retaining required attribution and license terms.

RustEdge source code is licensed under MPL-2.0.
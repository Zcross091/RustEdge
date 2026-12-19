# RustEdge

An open-source, community-driven browser prototype combining a standalone Rust ad/tracker filtering library (`crates/privacy-shield`) with an interactive desktop-browser UI prototype built in React, TypeScript, Vite, and Tailwind CSS.

> **Project status:** `privacy-shield` is a real, tested Rust crate (`rust-toolchain.toml` pinned to `1.90.0`). The web UI in `src/` is an interactive browser mockup styled with a Fluent 2 / Mica dark shell and runs a client-side TypeScript simulation (`src/engine/adblockEngine.ts`). A native Servo desktop shell is **not** built yet.

## What's in This Repository

### 1. Rust Crate (`crates/privacy-shield`)
Backed by [`adblock-rust`](https://github.com/brave/adblock-rust) (`0.13`), [`redb`](https://github.com/cberner/redb) (`2.1`), and [`crossbeam-channel`](https://github.com/crossbeam-rs/crossbeam) (`0.5`):

- **Network request filtering:** Evaluates `(request_url, source_url, request_type)` against Adblock Plus / EasyList-syntax rules via `adblock-rust`.
- **Per-site & global toggles:** Persists state to `redb` (`settings` and `disabled_sites` tables) before updating in-memory `Arc<RwLock<ShieldState>>` so failed DB writes don't cause memory/disk drift.
- **Cosmetic CSS lookup:** Generates `display: none !important;` selectors for a given page URL (`cosmetic_css_for`).
- **Lock-free telemetry stream:** Emits `BlockedEvent` structs over a `crossbeam-channel` receiver.
- **URL & rule helpers:** `extract_domain`, `normalize_url_input` (with percent-encoded search queries), `classify_rule_kind`, and `is_shield_active_for_domain`.
- **Unit tests & CLI probe:** 5 passing unit tests plus a standalone `check_url` example binary.

### 2. Interactive Web UI Prototype (`src/`)
Built with React 19, TypeScript, Vite, and Tailwind CSS v4:

- **Fluent 2 / Mica dark browser chrome:** Original open-source RustEdge shield-wave emblem, unified tab strip, pill omnibox with inside-the-pill Reader Mode & Shield counter, favorites bar, rounded inset viewport frame, and slim right companion rail.
- **Vertical tabs & workspaces:** Collapsible sidebar with active tab indicator, tab groups, hover close, and switchable workspaces.
- **Split-screen & Demo:** Resizable side-by-side simulated viewports plus a Before/After blocker demo button.
- **Shield Lab & Release Crate views:** Rule tester, filter rule editor, simulated `redb` state controls, telemetry log, and source file viewer.
- **Quick Search (`Ctrl+K`):** Keyboard-navigable command palette across actions, workspaces, tabs, and simulated sites.

## Planned (Not Built Yet)

- **Phase 1 — Servo bootstrap:** Minimal single-window `servoshell` host with `WebRender`.
- **Phase 2 — Native shell UI:** Address bar, reload, and Shield toggle/counter wired to Rust state.
- **Phase 3 — Native `http_loader` hook:** Integrate `privacy-shield` directly into Servo's `net` pipeline and inject Stylo cosmetic stylesheets before paint.

## Repository Layout

```text
RustEdge/
├── Cargo.toml
├── Cargo.lock
├── rust-toolchain.toml          # Pinned to Rust 1.90.0 (rustfmt + clippy)
├── .github/workflows/build.yml  # Rust fmt, clippy, test, release build
├── crates/
│   └── privacy-shield/
│       ├── Cargo.toml
│       ├── src/lib.rs
│       └── examples/check_url.rs
├── package.json
├── index.html
├── vite.config.ts
└── src/                         # React + TypeScript interactive UI prototype
    ├── App.tsx
    ├── index.css
    ├── components/
    ├── data/
    ├── engine/adblockEngine.ts
    └── types/
```

## Quick Start

### Rust Crate (`privacy-shield`)
Requires the pinned stable toolchain in `rust-toolchain.toml` (`1.90.0`).

```bash
# Run unit tests
cargo test --workspace

# Run the standalone URL checker example
cargo run -p privacy-shield --example check_url

# Formatting and lint checks (matches CI)
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- --deny warnings

# Build the release example binary
cargo build --release -p privacy-shield --example check_url
```

### Web UI Prototype
Requires Node.js and npm.

```bash
npm ci
npm run dev      # Start local Vite dev server on port 3000
npm run lint     # TypeScript type check (tsc --noEmit)
npm run build    # Production bundle in dist/
```

## CI / Releases

`.github/workflows/build.yml` runs on every push (`fmt`, `clippy --deny warnings`, `cargo test --workspace`, and `cargo build --release`). Pushing a `v*` tag builds and uploads `target/release/examples/check_url` to a GitHub Release.

*(Note: CI currently validates the Rust workspace only; run `npm run lint` and `npm run build` locally when modifying `src/`.)*

## Filter Lists & Licensing

This repository does **not** bundle EasyList or EasyPrivacy files directly. Unit tests and examples use a small original sample ruleset under MPL-2.0.

If you load EasyList or EasyPrivacy at runtime from [The EasyList authors](https://easylist.to/), note that EasyList and EasyPrivacy are dual-licensed under **GPLv3+** and **CC BY-SA 3.0+**. Any redistribution of modified EasyList files must comply with those terms and retain attribution to *The EasyList authors (https://easylist.to/)*.

Source code in this repository is licensed under the **Mozilla Public License 2.0 (MPL-2.0)**.

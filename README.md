# ServoShield (`privacy-shield`)

A standalone Rust ad and tracker filtering library (`privacy-shield`) backed by [`adblock-rust`](https://github.com/brave/adblock-rust) and [`redb`](https://github.com/cberner/redb), alongside an early-stage desktop browser prototype written mostly in Rust on top of [Servo](https://servo.org/).

> **Project status:** `privacy-shield` is built, tested, and ready to use as a standalone Rust crate today. The Servo browser shell is not built yet—everything browser-facing is planned and scoped strictly through Phase 3 until the core engine hook works.

## Working Now (`privacy-shield` crate)

- **Network request filtering:** Evaluates `(request_url, source_url, request_type)` against Adblock Plus / EasyList-syntax rules via `adblock-rust`.
- **Per-site & global toggles:** Thread-safe `Arc<RwLock<...>>` state with atomic local persistence in `redb` (`settings` and `disabled_sites` tables).
- **Cosmetic CSS lookup:** Generates `display: none !important;` selectors for a given page URL (`cosmetic_css_for`).
- **Lock-free telemetry stream:** Emits `BlockedEvent` structs over a `crossbeam-channel` receiver for UI or CLI consumers.
- **Standalone test suite & CLI example:** Compiles in under 30 seconds on stable Rust with zero C++ dependencies.

## Planned (Minimal Browser Shell — Phases 1–3)

These features do **not** exist yet:

- **Phase 1 — Servo bootstrap:** Minimal single-window `servoshell` host with `WebRender`.
- **Phase 2 — Minimal `egui` UI:** Address bar, reload button, and a single Omnibox Shield toggle + blocked counter.
- **Phase 3 — Native `http_loader` hook:** Wire `privacy-shield` directly into Servo's `net` resource pipeline to drop trackers before DNS resolution and inject Stylo cosmetic stylesheets before paint.

*Vertical tabs, isolated cookie-jar workspaces, split-screen viewports, and OS installers are explicitly deferred until Phase 3 works end-to-end.*

## Architecture

```text
Planned Browser Shell (winit + egui)
  ├── Telemetry (crossbeam-channel) <── [WORKING] privacy-shield (adblock-rust + redb)
  └── Toggle State (Arc<RwLock>)    ──> [PLANNED] Servo Core (libservo: net -> Stylo -> WebRender)
```

```text
rust-browser/
├── Cargo.toml
├── rust-toolchain.toml
└── crates/
    └── privacy-shield/
        ├── Cargo.toml
        ├── src/lib.rs
        └── examples/check_url.rs
```

## Quick Start (`privacy-shield` — <30s build)

Requires the pinned stable Rust toolchain in `rust-toolchain.toml` (MSRV `1.80`).

```bash
git clone https://github.com/Zcross091/rust-browser.git
cd rust-browser

# Run the unit test suite (blocking, cosmetic CSS, telemetry, redb persistence)
cargo test -p privacy-shield

# Run the standalone URL checker example
cargo run -p privacy-shield --example check_url
```

## Full Servo Build Note (Planned)

Servo is written mostly in Rust, but its JavaScript engine (`mozjs` / SpiderMonkey) is C++. When Phase 1 lands, building the full browser shell will require `python3`, `clang`/`llvm`, `ninja`, and `cmake`, and will follow Servo's pinned stable `rust-toolchain.toml`. Expect a **20–60+ minute cold build** on a typical machine unless `sccache` or prebuilt `mozjs` binaries are configured.

## Filter Lists & Licensing

This repository does **not** bundle EasyList or EasyPrivacy files directly. Unit tests and examples use a tiny original sample ruleset under MPL-2.0.

If you load EasyList or EasyPrivacy at runtime from [The EasyList authors (https://easylist.to/)](https://easylist.to/), note that EasyList and EasyPrivacy are dual-licensed under **GPLv3+** and **CC BY-SA 3.0+**. Any redistribution of modified EasyList files must comply with those license terms and retain attribution to *The EasyList authors (https://easylist.to/)*.

## Contributing

Open an issue before large architectural PRs. Verify checks locally:

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets
cargo test --workspace
```

## License

Source code in this repository is licensed under the **Mozilla Public License 2.0 (MPL-2.0)** — see [LICENSE](LICENSE).

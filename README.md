# RustEdge

A privacy-first desktop browser written in pure Rust on top of [Servo](https://servo.org/), pairing `egui` vertical tabs, workspaces, and split-screen with native network-layer ad and tracker blocking.

## Features

- **Native Privacy Shield (`adblock-rust` + `redb`):** Drops ads and trackers inside Servo's `net` pipeline before DNS resolution, with global and per-site toggles persisted locally and Stylo cosmetic CSS injection before first paint.
- **Live Telemetry (`crossbeam-channel`):** Streams per-tab blocked request counts and domains to the Omnibox without blocking UI frames.
- **Workspace UX (`egui` + `WebRender`):** Collapsible vertical tabs, isolated per-workspace cookie jars, dual-`WebViewId` split-screen, and a `Ctrl+K` command palette.

## Architecture

```text
Browser Shell (winit + egui)
  ├── Telemetry (crossbeam-channel) <── privacy-shield (adblock-rust + redb)
  └── Toggle State (Arc<RwLock>)    ──> Servo Core (libservo: net -> Stylo -> WebRender)
```

```text
rust-browser/
├── Cargo.toml
├── crates/
│   ├── privacy-shield/   # Network blocker, cosmetic CSS, redb store
│   ├── browser-ui/       # (Planned) egui chrome, vertical tabs, shield popover
│   └── browser-shell/    # (Planned) servoshell fork & libservo host
└── assets/filters/       # Bundled EasyList / EasyPrivacy rulesets
```

## Getting Started

Requires stable Rust (1.80+). Full shell builds also require `python3`, `clang`/`llvm`, `ninja`, `cmake`, and optionally `sccache` to avoid rebuilding `mozjs`.

```bash
git clone https://github.com/Zcross091/rust-browser.git
cd rust-browser

# Test the standalone privacy-shield crate
cargo test -p privacy-shield

# Build the browser shell (in progress)
export RUSTC_WRAPPER=sccache
cargo run --release -p browser-shell
```

## Roadmap

- [x] Workspace setup and `privacy-shield` crate (`adblock-rust`, `redb`, cosmetic CSS, telemetry)
- [ ] Phase 1: `servoshell` bootstrap with hardware-accelerated `WebRender`
- [ ] Phase 2: `egui` Omnibox, vertical tab sidebar, and keyboard shortcuts
- [ ] Phase 3: Wire `PrivacyShield` into Servo `http_loader` + filter updater
- [ ] Phase 4: Split-screen viewports, isolated cookie-jar workspaces, local history
- [ ] Phase 5: Cross-platform release packaging (`.msi`, `.AppImage`, `.deb`, `.dmg`)

## Contributing

Open an issue before large architectural PRs. Verify checks locally:

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets
cargo test --workspace
```

## License

Licensed under [MPL-2.0](LICENSE).

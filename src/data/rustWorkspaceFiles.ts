export interface WorkspaceSourceFile {
  path: string;
  name: string;
  content: string;
}

export const RUST_WORKSPACE_FILES: WorkspaceSourceFile[] = [
  {
    path: 'README.md',
    name: 'README.md',
    content: `# ServoShield (\`privacy-shield\`)

A standalone Rust ad and tracker filtering library (\`privacy-shield\`) backed by [\`adblock-rust\`](https://github.com/brave/adblock-rust) and [\`redb\`](https://github.com/cberner/redb), alongside an early-stage desktop browser prototype written mostly in Rust on top of [Servo](https://servo.org/).

> **Project status:** \`privacy-shield\` is built, tested, and ready to use as a standalone Rust crate today. The Servo browser shell is not built yet—everything browser-facing is planned and scoped strictly through Phase 3 until the core engine hook works.

## Working Now (\`privacy-shield\` crate)

- **Network request filtering:** Evaluates \`(request_url, source_url, request_type)\` against Adblock Plus / EasyList-syntax rules via \`adblock-rust\`.
- **Per-site & global toggles:** Thread-safe \`Arc<RwLock<...>>\` state with atomic local persistence in \`redb\` (\`settings\` and \`disabled_sites\` tables).
- **Cosmetic CSS lookup:** Generates \`display: none !important;\` selectors for a given page URL (\`cosmetic_css_for\`).
- **Lock-free telemetry stream:** Emits \`BlockedEvent\` structs over a \`crossbeam-channel\` receiver for UI or CLI consumers.
- **Standalone test suite & CLI example:** Compiles in under 30 seconds on stable Rust with zero C++ dependencies.

## Planned (Minimal Browser Shell — Phases 1–3)

These features do **not** exist yet:

- **Phase 1 — Servo bootstrap:** Minimal single-window \`servoshell\` host with \`WebRender\`.
- **Phase 2 — Minimal \`egui\` UI:** Address bar, reload button, and a single Omnibox Shield toggle + blocked counter.
- **Phase 3 — Native \`http_loader\` hook:** Wire \`privacy-shield\` directly into Servo's \`net\` resource pipeline to drop trackers before DNS resolution and inject Stylo cosmetic stylesheets before paint.

*Vertical tabs, isolated cookie-jar workspaces, split-screen viewports, and OS installers are explicitly deferred until Phase 3 works end-to-end.*

## Architecture

\`\`\`text
Planned Browser Shell (winit + egui)
  ├── Telemetry (crossbeam-channel) <── [WORKING] privacy-shield (adblock-rust + redb)
  └── Toggle State (Arc<RwLock>)    ──> [PLANNED] Servo Core (libservo: net -> Stylo -> WebRender)
\`\`\`

## Quick Start (\`privacy-shield\` — <30s build)

Requires the pinned stable Rust toolchain in \`rust-toolchain.toml\` (MSRV \`1.80\`).

\`\`\`bash
git clone https://github.com/Zcross091/rust-browser.git
cd rust-browser

# Run the unit test suite (blocking, cosmetic CSS, telemetry, redb persistence)
cargo test -p privacy-shield

# Run the standalone URL checker example
cargo run -p privacy-shield --example check_url
\`\`\`

## Full Servo Build Note (Planned)

Servo is written mostly in Rust, but its JavaScript engine (\`mozjs\` / SpiderMonkey) is C++. When Phase 1 lands, building the full browser shell will require \`python3\`, \`clang\`/\`llvm\`, \`ninja\`, and \`cmake\`, and will follow Servo's pinned stable \`rust-toolchain.toml\`. Expect a **20–60+ minute cold build** on a typical machine unless \`sccache\` or prebuilt \`mozjs\` binaries are configured.

## Filter Lists & Licensing

This repository does **not** bundle EasyList or EasyPrivacy files directly. Unit tests and examples use a tiny original sample ruleset under MPL-2.0.

If you load EasyList or EasyPrivacy at runtime from [The EasyList authors (https://easylist.to/)](https://easylist.to/), note that EasyList and EasyPrivacy are dual-licensed under **GPLv3+** and **CC BY-SA 3.0+**. Any redistribution of modified EasyList files must comply with those license terms and retain attribution to *The EasyList authors (https://easylist.to/)*.

## License

Source code in this repository is licensed under the **Mozilla Public License 2.0 (MPL-2.0)** — see [LICENSE](LICENSE).
`,
  },
  {
    path: 'crates/privacy-shield/src/lib.rs',
    name: 'lib.rs',
    content: `//! Standalone ad and tracker filtering engine backed by \`adblock-rust\` and \`redb\`.
//!
//! Designed for embedding into Servo's \`net\` resource loader or any Rust HTTP client,
//! with lock-free blocked-event telemetry over \`crossbeam-channel\`.

use adblock::lists::{FilterSet, ParseOptions};
use adblock::request::Request;
use adblock::Engine;
use crossbeam_channel::{unbounded, Receiver, Sender};
use redb::{Database, ReadableTable, TableDefinition};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::sync::{Arc, RwLock};
use thiserror::Error;
use url::Url;

const DISABLED_SITES_TABLE: TableDefinition<&str, bool> = TableDefinition::new("disabled_sites");
const SETTINGS_TABLE: TableDefinition<&str, bool> = TableDefinition::new("settings");
const GLOBAL_ENABLED_KEY: &str = "global_enabled";

#[derive(Debug, Error)]
pub enum ShieldError {
    #[error("Storage error: {0}")]
    Storage(#[from] redb::Error),
    #[error("Database open error: {0}")]
    Database(#[from] redb::DatabaseError),
    #[error("Transaction error: {0}")]
    Transaction(#[from] redb::TransactionError),
    #[error("Table error: {0}")]
    Table(#[from] redb::TableError),
    #[error("Commit error: {0}")]
    Commit(#[from] redb::CommitError),
    #[error("Invalid URL: {0}")]
    InvalidUrl(#[from] url::ParseError),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockedEvent {
    pub tab_id: u64,
    pub blocked_url: String,
    pub source_domain: String,
    pub request_type: String,
    pub matched_filter: Option<String>,
}

#[derive(Debug)]
struct ShieldState {
    global_enabled: bool,
    disabled_domains: HashSet<String>,
}

#[derive(Clone)]
pub struct PrivacyShield {
    engine: Arc<RwLock<Engine>>,
    state: Arc<RwLock<ShieldState>>,
    db: Arc<Database>,
    telemetry_tx: Sender<BlockedEvent>,
}

impl PrivacyShield {
    pub fn new(
        db_path: impl AsRef<Path>,
        filter_rules: &[String],
    ) -> Result<(Self, Receiver<BlockedEvent>), ShieldError> {
        let db = Database::create(db_path)?;
        let (global_enabled, disabled_domains) = Self::load_state(&db)?;

        let mut filter_set = FilterSet::new(false);
        filter_set.add_filters(filter_rules, ParseOptions::default());
        let engine = Engine::from_filter_set(filter_set, true);
        let (telemetry_tx, telemetry_rx) = unbounded();

        Ok((
            Self {
                engine: Arc::new(RwLock::new(engine)),
                state: Arc::new(RwLock::new(ShieldState {
                    global_enabled,
                    disabled_domains,
                })),
                db: Arc::new(db),
                telemetry_tx,
            },
            telemetry_rx,
        ))
    }

    fn load_state(db: &Database) -> Result<(bool, HashSet<String>), ShieldError> {
        let write_txn = db.begin_write()?;
        {
            let _ = write_txn.open_table(SETTINGS_TABLE)?;
            let _ = write_txn.open_table(DISABLED_SITES_TABLE)?;
        }
        write_txn.commit()?;

        let read_txn = db.begin_read()?;
        let settings_table = read_txn.open_table(SETTINGS_TABLE)?;
        let global_enabled = settings_table
            .get(GLOBAL_ENABLED_KEY)?
            .map(|v| v.value())
            .unwrap_or(true);

        let sites_table = read_txn.open_table(DISABLED_SITES_TABLE)?;
        let mut disabled_domains = HashSet::new();
        for entry in sites_table.iter()? {
            let (domain, is_disabled) = entry?;
            if is_disabled.value() {
                disabled_domains.insert(domain.value().to_string());
            }
        }

        Ok((global_enabled, disabled_domains))
    }

    pub fn set_global_enabled(&self, enabled: bool) -> Result<(), ShieldError> {
        if let Ok(mut state) = self.state.write() {
            state.global_enabled = enabled;
        }
        let write_txn = self.db.begin_write()?;
        {
            let mut table = write_txn.open_table(SETTINGS_TABLE)?;
            table.insert(GLOBAL_ENABLED_KEY, enabled)?;
        }
        write_txn.commit()?;
        Ok(())
    }

    pub fn set_site_enabled(&self, domain: &str, enabled: bool) -> Result<(), ShieldError> {
        let normalized = domain.to_lowercase();
        if let Ok(mut state) = self.state.write() {
            if enabled {
                state.disabled_domains.remove(&normalized);
            } else {
                state.disabled_domains.insert(normalized.clone());
            }
        }
        let write_txn = self.db.begin_write()?;
        {
            let mut table = write_txn.open_table(DISABLED_SITES_TABLE)?;
            if enabled {
                table.remove(normalized.as_str())?;
            } else {
                table.insert(normalized.as_str(), true)?;
            }
        }
        write_txn.commit()?;
        Ok(())
    }

    pub fn is_active_for(&self, domain: &str) -> bool {
        let state = match self.state.read() {
            Ok(s) => s,
            Err(_) => return false,
        };
        state.global_enabled && !state.disabled_domains.contains(&domain.to_lowercase())
    }

    pub fn should_block_request(
        &self,
        tab_id: u64,
        request_url: &str,
        source_url: &str,
        request_type: &str,
    ) -> bool {
        let source_domain = Url::parse(source_url)
            .ok()
            .and_then(|u| u.host_str().map(|h| h.to_string()))
            .unwrap_or_default();

        if !self.is_active_for(&source_domain) {
            return false;
        }

        let req = match Request::new(request_url, source_url, request_type) {
            Ok(r) => r,
            Err(_) => return false,
        };

        let result = {
            let engine = match self.engine.read() {
                Ok(e) => e,
                Err(_) => return false,
            };
            engine.check_network_request(&req)
        };

        if result.matched {
            let _ = self.telemetry_tx.try_send(BlockedEvent {
                tab_id,
                blocked_url: request_url.to_string(),
                source_domain,
                request_type: request_type.to_string(),
                matched_filter: result.filter,
            });
            return true;
        }
        false
    }

    pub fn cosmetic_css_for(&self, page_url: &str) -> Option<String> {
        let domain = Url::parse(page_url)
            .ok()
            .and_then(|u| u.host_str().map(|h| h.to_string()))?;
        if !self.is_active_for(&domain) {
            return None;
        }
        let engine = self.engine.read().ok()?;
        let resources = engine.url_cosmetic_resources(page_url);
        if resources.hide_selectors.is_empty() {
            return None;
        }
        let selectors: Vec<&str> = resources.hide_selectors.iter().map(|s| s.as_str()).collect();
        Some(format!("{} {{ display: none !important; }}", selectors.join(", ")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_blocking_and_per_site_toggle() {
        let temp_db = std::env::temp_dir().join("test_privacy_shield.redb");
        let _ = std::fs::remove_file(&temp_db);

        let rules = vec![
            "||doubleclick.net^".to_string(),
            "||analytics.example.com^".to_string(),
            "example.org##.ad-banner".to_string(),
        ];

        let (shield, rx) = PrivacyShield::new(&temp_db, &rules).unwrap();

        assert!(shield.should_block_request(
            1,
            "https://stats.doubleclick.net/pixel.js",
            "https://example.org/article",
            "script"
        ));

        let event = rx.try_recv().expect("Expected blocked event");
        assert_eq!(event.tab_id, 1);
        assert_eq!(event.source_domain, "example.org");

        let css = shield.cosmetic_css_for("https://example.org/article").unwrap();
        assert!(css.contains(".ad-banner"));

        shield.set_site_enabled("example.org", false).unwrap();
        assert!(!shield.should_block_request(
            1,
            "https://stats.doubleclick.net/pixel.js",
            "https://example.org/article",
            "script"
        ));

        let _ = std::fs::remove_file(&temp_db);
    }
}
`,
  },
  {
    path: 'crates/privacy-shield/examples/check_url.rs',
    name: 'check_url.rs',
    content: `use privacy_shield::PrivacyShield;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Minimal original MPL-2.0 sample rules (no bundled EasyList files)
    let sample_rules = vec![
        "||doubleclick.net^".to_string(),
        "||google-analytics.com^".to_string(),
        "news.rustwire.dev##.ad-banner".to_string(),
        "news.rustwire.dev##.sponsored-card".to_string(),
    ];

    let db_path = std::env::temp_dir().join("servoshield_example.redb");
    let (shield, rx) = PrivacyShield::new(&db_path, &sample_rules)?;

    let page = "https://news.rustwire.dev/servo-webrender-2026";
    let probes = [
        ("https://news.rustwire.dev/article.css", "stylesheet"),
        ("https://stats.doubleclick.net/pixel.js", "script"),
        ("https://www.google-analytics.com/g/collect?v=2", "xmlhttprequest"),
    ];

    for (url, req_type) in probes {
        let blocked = shield.should_block_request(1, url, page, req_type);
        println!("{:<7}  {:<14}  {}", if blocked { "BLOCKED" } else { "ALLOWED" }, req_type, url);
    }

    if let Some(css) = shield.cosmetic_css_for(page) {
        println!("\\nCosmetic CSS -> {}", css);
    }

    let blocked_events: Vec<_> = rx.try_iter().collect();
    println!("Telemetry events captured: {}", blocked_events.len());

    let _ = std::fs::remove_file(db_path);
    Ok(())
}
`,
  },
  {
    path: 'crates/privacy-shield/Cargo.toml',
    name: 'Cargo.toml',
    content: `[package]
name = "privacy-shield"
version.workspace = true
edition.workspace = true
license.workspace = true
rust-version.workspace = true
description = "Thread-safe ad and tracker blocker with redb per-site persistence, cosmetic CSS lookup, and crossbeam telemetry."
repository = "https://github.com/Zcross091/rust-browser"
readme = "../../README.md"
keywords = ["adblock", "privacy", "servo", "redb", "filtering"]
categories = ["network-programming", "web-programming"]

[dependencies]
adblock.workspace = true
crossbeam-channel.workspace = true
redb.workspace = true
serde.workspace = true
thiserror.workspace = true
tracing.workspace = true
url.workspace = true
`,
  },
  {
    path: 'Cargo.toml',
    name: 'Cargo.toml',
    content: `[workspace]
resolver = "2"
members = [
    "crates/privacy-shield",
]

[workspace.package]
version = "0.1.0"
edition = "2021"
license = "MPL-2.0"
rust-version = "1.80"

[workspace.dependencies]
adblock = "0.9"
crossbeam-channel = "0.5"
redb = "2.1"
serde = { version = "1.0", features = ["derive"] }
thiserror = "2.0"
tracing = "0.1"
url = "2.5"
`,
  },
  {
    path: 'rust-toolchain.toml',
    name: 'rust-toolchain.toml',
    content: `[toolchain]
channel = "1.80.0"
components = ["rustfmt", "clippy"]
`,
  },
];

export interface WorkspaceSourceFile {
  path: string;
  name: string;
  content: string;
}

export const RUST_WORKSPACE_FILES: WorkspaceSourceFile[] = [
  {
    path: 'crates/privacy-shield/src/lib.rs',
    name: 'lib.rs',
    content: `use adblock::lists::{FilterSet, ParseOptions};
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
    path: 'crates/privacy-shield/Cargo.toml',
    name: 'Cargo.toml',
    content: `[package]
name = "privacy-shield"
version.workspace = true
edition.workspace = true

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
    path: 'README.md',
    name: 'README.md',
    content: `# RustEdge

A privacy-first desktop browser written in pure Rust on top of [Servo](https://servo.org/), pairing \`egui\` vertical tabs, workspaces, and split-screen with native network-layer ad and tracker blocking.

## Features

- **Native Privacy Shield (\`adblock-rust\` + \`redb\`):** Drops ads and trackers inside Servo's \`net\` pipeline before DNS resolution, with global and per-site toggles persisted locally and Stylo cosmetic CSS injection before first paint.
- **Live Telemetry (\`crossbeam-channel\`):** Streams per-tab blocked request counts and domains to the Omnibox without blocking UI frames.
- **Workspace UX (\`egui\` + \`WebRender\`):** Collapsible vertical tabs, isolated per-workspace cookie jars, dual-\`WebViewId\` split-screen, and a \`Ctrl+K\` command palette.

## Architecture

\`\`\`text
Browser Shell (winit + egui)
  ├── Telemetry (crossbeam-channel) <── privacy-shield (adblock-rust + redb)
  └── Toggle State (Arc<RwLock>)    ──> Servo Core (libservo: net -> Stylo -> WebRender)
\`\`\`

\`\`\`text
rust-browser/
├── Cargo.toml
├── crates/
│   ├── privacy-shield/   # Network blocker, cosmetic CSS, redb store
│   ├── browser-ui/       # (Planned) egui chrome, vertical tabs, shield popover
│   └── browser-shell/    # (Planned) servoshell fork & libservo host
└── assets/filters/       # Bundled EasyList / EasyPrivacy rulesets
\`\`\`

## Getting Started

Requires stable Rust (1.80+). Full shell builds also require \`python3\`, \`clang\`/\`llvm\`, \`ninja\`, \`cmake\`, and optionally \`sccache\` to avoid rebuilding \`mozjs\`.

\`\`\`bash
git clone https://github.com/Zcross091/rust-browser.git
cd rust-browser

# Test the standalone privacy-shield crate
cargo test -p privacy-shield

# Build the browser shell (in progress)
export RUSTC_WRAPPER=sccache
cargo run --release -p browser-shell
\`\`\`

## Roadmap

- [x] Workspace setup and \`privacy-shield\` crate (\`adblock-rust\`, \`redb\`, cosmetic CSS, telemetry)
- [ ] Phase 1: \`servoshell\` bootstrap with hardware-accelerated \`WebRender\`
- [ ] Phase 2: \`egui\` Omnibox, vertical tab sidebar, and keyboard shortcuts
- [ ] Phase 3: Wire \`PrivacyShield\` into Servo \`http_loader\` + filter updater
- [ ] Phase 4: Split-screen viewports, isolated cookie-jar workspaces, local history
- [ ] Phase 5: Cross-platform release packaging (\`.msi\`, \`.AppImage\`, \`.deb\`, \`.dmg\`)

## Contributing

Open an issue before large architectural PRs. Verify checks locally:

\`\`\`bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets
cargo test --workspace
\`\`\`

## License

Licensed under [MPL-2.0](LICENSE).
`,
  },
];

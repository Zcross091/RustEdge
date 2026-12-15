import { RoadmapMilestone } from '../types/browser';

export interface WorkspaceSourceFile {
  path: string;
  name: string;
  crate: string;
  language: 'toml' | 'rust' | 'markdown' | 'txt';
  description: string;
  content: string;
}

export const RUST_WORKSPACE_FILES: WorkspaceSourceFile[] = [
  {
    path: 'Cargo.toml',
    name: 'Cargo.toml',
    crate: 'workspace',
    language: 'toml',
    description: 'Root Cargo workspace manifest and shared crate dependencies.',
    content: `[workspace]
resolver = "2"
members = [
    "crates/privacy-shield",
    "crates/browser-ui",
    "crates/browser-shell",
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
    crate: 'privacy-shield',
    language: 'toml',
    description: 'Manifest for the standalone native ad/tracker blocker crate.',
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
    path: 'crates/privacy-shield/src/lib.rs',
    name: 'lib.rs',
    crate: 'privacy-shield',
    language: 'rust',
    description: 'Thread-safe adblock-rust engine, redb persistence, Stylo cosmetic CSS lookup, and crossbeam telemetry.',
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

/// Event streamed to the UI thread whenever a request is blocked.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockedEvent {
    pub tab_id: u64,
    pub blocked_url: String,
    pub source_domain: String,
    pub request_type: String,
    pub matched_filter: Option<String>,
}

/// In-memory state for fast checks on Servo's network thread.
#[derive(Debug)]
struct ShieldState {
    global_enabled: bool,
    disabled_domains: HashSet<String>,
}

/// Thread-safe Privacy Shield handle shared between Servo's \`net\` thread and the UI thread.
#[derive(Clone)]
pub struct PrivacyShield {
    engine: Arc<RwLock<Engine>>,
    state: Arc<RwLock<ShieldState>>,
    db: Arc<Database>,
    telemetry_tx: Sender<BlockedEvent>,
}

impl PrivacyShield {
    /// Initializes the shield with a \`redb\` database path and initial EasyList/EasyPrivacy rules.
    pub fn new(
        db_path: impl AsRef<Path>,
        filter_rules: &[String],
    ) -> Result<(Self, Receiver<BlockedEvent>), ShieldError> {
        let db = Database::create(db_path)?;

        // Load persisted global toggle & per-site exceptions
        let (global_enabled, disabled_domains) = Self::load_state(&db)?;

        // Compile adblock-rust engine
        let mut filter_set = FilterSet::new(false);
        filter_set.add_filters(filter_rules, ParseOptions::default());
        let engine = Engine::from_filter_set(filter_set, true);

        let (telemetry_tx, telemetry_rx) = unbounded();

        let shield = Self {
            engine: Arc::new(RwLock::new(engine)),
            state: Arc::new(RwLock::new(ShieldState {
                global_enabled,
                disabled_domains,
            })),
            db: Arc::new(db),
            telemetry_tx,
        };

        Ok((shield, telemetry_rx))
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

    /// Hot-reloads filter lists (e.g., after a background EasyList update).
    pub fn update_filters(&self, filter_rules: &[String]) {
        let mut filter_set = FilterSet::new(false);
        filter_set.add_filters(filter_rules, ParseOptions::default());
        let new_engine = Engine::from_filter_set(filter_set, true);

        if let Ok(mut engine) = self.engine.write() {
            *engine = new_engine;
        }
    }

    /// Master On/Off toggle for the entire browser.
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

    /// Per-site On/Off toggle triggered from the Omnibox Shield button.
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

    /// Checks whether the shield is currently active for a given domain.
    pub fn is_active_for(&self, domain: &str) -> bool {
        let state = match self.state.read() {
            Ok(s) => s,
            Err(_) => return false,
        };
        state.global_enabled && !state.disabled_domains.contains(&domain.to_lowercase())
    }

    /// Called by Servo's \`net\` resource loader BEFORE dispatching an HTTP/HTTPS request.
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

    /// Returns CSS selectors to inject into Servo's Stylo engine for cosmetic hiding.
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
    path: 'crates/browser-ui/src/lib.rs',
    name: 'lib.rs',
    crate: 'browser-ui',
    language: 'rust',
    description: 'Planned egui browser chrome: Omnibox, vertical tabs, Shield popover, and 60fps telemetry drain.',
    content: `use crossbeam_channel::Receiver;
use privacy_shield::{BlockedEvent, PrivacyShield};
use std::collections::HashMap;

pub struct BrowserUiState {
    pub sidebar_expanded: bool,
    pub split_screen_active: bool,
    pub active_workspace: String,
    pub tab_blocked_counts: HashMap<u64, usize>,
    pub recent_events: Vec<BlockedEvent>,
}

impl BrowserUiState {
    /// Drain lock-free telemetry channel once per egui frame without blocking WebRender.
    pub fn drain_telemetry(&mut self, rx: &Receiver<BlockedEvent>) {
        while let Ok(event) = rx.try_recv() {
            *self.tab_blocked_counts.entry(event.tab_id).or_insert(0) += 1;
            self.recent_events.push(event);
            if self.recent_events.len() > 250 {
                self.recent_events.remove(0);
            }
        }
    }

    /// Invoked when the user clicks the Omnibox Shield button for the active domain.
    pub fn toggle_site_shield(&self, shield: &PrivacyShield, domain: &str) -> bool {
        let next_state = !shield.is_active_for(domain);
        let _ = shield.set_site_enabled(domain, next_state);
        next_state
    }
}
`,
  },
  {
    path: 'crates/browser-shell/src/main.rs',
    name: 'main.rs',
    crate: 'browser-shell',
    language: 'rust',
    description: 'Planned servoshell host binding libservo http_loader hook and dual WebViewId WebRender rects.',
    content: `use privacy_shield::PrivacyShield;

/// Hook called directly inside Servo's \`components/net/http_loader.rs\`
/// prior to DNS resolution or TLS handshake.
pub fn pre_fetch_intercept(
    shield: &PrivacyShield,
    tab_id: u64,
    request_url: &str,
    origin_url: &str,
    resource_type: &str,
) -> Result<(), String> {
    if shield.should_block_request(tab_id, request_url, origin_url, resource_type) {
        return Err(format!("Blocked by Privacy Shield: {}", request_url));
    }
    Ok(())
}

/// Dual-pane WebView layout descriptor for native WebRender split-screen.
pub struct SplitViewportLayout {
    pub left_webview_id: u64,
    pub right_webview_id: Option<u64>,
    pub divider_ratio: f32, // Clamped 0.25..=0.75
}

fn main() {
    println!("RustEdge browser-shell (libservo + webrender + egui)");
}
`,
  },
  {
    path: 'assets/filters/easylist_subset.txt',
    name: 'easylist_subset.txt',
    crate: 'assets',
    language: 'txt',
    description: 'Bundled default EasyList, EasyPrivacy, and cosmetic selector ruleset.',
    content: `! Title: RustEdge Bundled Core Ruleset
! License: MPL-2.0
! Network Ad & Tracker Rules
||doubleclick.net^
||googlesyndication.com^
||adnxs.com^
||taboola.com^
||google-analytics.com^
||segment.io^
||hotjar.com^
||telemetry.admetrics.co^
/ad-delivery/*.js$script
/collect?v=$xmlhttprequest

! Cosmetic Stylo Injection Rules
news.rustwire.dev##.ad-banner
news.rustwire.dev##.sponsored-card
shop.coppercraft.io##.promo-banner
social.devstream.net##.promoted-post
##.tracker-pixel-banner
`,
  },
  {
    path: 'README.md',
    name: 'README.md',
    crate: 'workspace',
    language: 'markdown',
    description: 'Project overview, Cargo workspace architecture, build instructions, and roadmap.',
    content: `# RustEdge (Working Title)

A high-performance, privacy-first desktop web browser built in pure Rust on top of the Servo rendering engine.

Combining modern productivity workflows (vertical tabs, workspaces, split-screen) with native, engine-level ad and tracker blocking—without Chromium's memory overhead.

## Key Features

- Engine-Level Interception powered by adblock-rust inside Servo's net pipeline
- One-Click Master & Per-Site Toggles persisted locally via redb
- Live Telemetry streamed to egui over lock-free crossbeam-channel queues
- Cosmetic Filtering injected into Servo's Stylo engine before first paint
- Vertical Tabs, Isolated Workspaces, Native Split-Screen, and Command Palette (Ctrl+K)

## Build & Test the Privacy Shield

\`\`\`bash
git clone https://github.com/Zcross091/rust-browser.git
cd rust-browser
cargo test -p privacy-shield
\`\`\`

## License

Licensed under the Mozilla Public License 2.0 (MPL-2.0).
`,
  },
];

export const INITIAL_ROADMAP: RoadmapMilestone[] = [
  {
    id: 'm-0',
    phase: 'Foundation',
    title: 'Core Workspace & privacy-shield Crate',
    summary: 'Thread-safe adblock-rust engine, redb per-site persistence, cosmetic CSS lookup, and lock-free telemetry.',
    completed: true,
  },
  {
    id: 'm-1',
    phase: 'Phase 1',
    title: 'Servo Bootstrap & Build Pipeline',
    summary: 'Integrate servoshell into browser-shell with hardware-accelerated WebRender + surfman and sccache.',
    completed: false,
  },
  {
    id: 'm-2',
    phase: 'Phase 2',
    title: 'Edge-Style UI Chrome in egui',
    summary: 'Implement Omnibox, collapsible vertical tab sidebar with tree grouping, and keyboard shortcuts.',
    completed: false,
  },
  {
    id: 'm-3',
    phase: 'Phase 3',
    title: 'Live Shield Integration & Filter Updater',
    summary: 'Wire PrivacyShield into Servo http_loader, build Omnibox Shield popover, and weekly EasyList sync.',
    completed: false,
  },
  {
    id: 'm-4',
    phase: 'Phase 4',
    title: 'Workspaces, Split-Screen & Local Storage',
    summary: 'Dual WebViewId WebRender split-screen, isolated CookieJar workspaces, and redb history search.',
    completed: false,
  },
  {
    id: 'm-5',
    phase: 'Phase 5',
    title: 'Performance Tuning & Packaging',
    summary: 'Lock 60+ FPS UI frame times, bundle Stylo assets & SSL roots into .msi, .AppImage, and .dmg builds.',
    completed: false,
  },
];

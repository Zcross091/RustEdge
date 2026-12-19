//! Standalone ad and tracker filtering engine backed by `adblock-rust` and `redb`.
//!
//! Designed for embedding into Servo's `net` resource loader or any Rust HTTP client,
//! with lock-free blocked-event telemetry over `crossbeam-channel`.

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
    Storage(Box<redb::Error>),
    #[error("Storage IO error: {0}")]
    StorageIo(Box<redb::StorageError>),
    #[error("Database open error: {0}")]
    Database(Box<redb::DatabaseError>),
    #[error("Transaction error: {0}")]
    Transaction(Box<redb::TransactionError>),
    #[error("Table error: {0}")]
    Table(Box<redb::TableError>),
    #[error("Commit error: {0}")]
    Commit(Box<redb::CommitError>),
    #[error("Invalid URL: {0}")]
    InvalidUrl(#[from] url::ParseError),
}

impl From<redb::Error> for ShieldError {
    fn from(err: redb::Error) -> Self {
        Self::Storage(Box::new(err))
    }
}

impl From<redb::StorageError> for ShieldError {
    fn from(err: redb::StorageError) -> Self {
        Self::StorageIo(Box::new(err))
    }
}

impl From<redb::DatabaseError> for ShieldError {
    fn from(err: redb::DatabaseError) -> Self {
        Self::Database(Box::new(err))
    }
}

impl From<redb::TransactionError> for ShieldError {
    fn from(err: redb::TransactionError) -> Self {
        Self::Transaction(Box::new(err))
    }
}

impl From<redb::TableError> for ShieldError {
    fn from(err: redb::TableError) -> Self {
        Self::Table(Box::new(err))
    }
}

impl From<redb::CommitError> for ShieldError {
    fn from(err: redb::CommitError) -> Self {
        Self::Commit(Box::new(err))
    }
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

        let mut filter_set = FilterSet::new(true);
        let list_text = filter_rules.join("\n");
        filter_set.add_filter_list(list_text, ParseOptions::default());
        let engine = Engine::new_with_filter_set(filter_set);
        let (telemetry_tx, telemetry_rx) = unbounded();

        #[allow(clippy::arc_with_non_send_sync)]
        let engine = Arc::new(RwLock::new(engine));

        Ok((
            Self {
                engine,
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
        // Persist first so in-memory state never diverges if the DB write fails.
        let write_txn = self.db.begin_write()?;
        {
            let mut table = write_txn.open_table(SETTINGS_TABLE)?;
            table.insert(GLOBAL_ENABLED_KEY, enabled)?;
        }
        write_txn.commit()?;
        if let Ok(mut state) = self.state.write() {
            state.global_enabled = enabled;
        }
        Ok(())
    }

    pub fn set_site_enabled(&self, domain: &str, enabled: bool) -> Result<(), ShieldError> {
        let normalized = domain.to_lowercase();
        // Persist first so in-memory state never diverges if the DB write fails.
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
        if let Ok(mut state) = self.state.write() {
            if enabled {
                state.disabled_domains.remove(&normalized);
            } else {
                state.disabled_domains.insert(normalized);
            }
        }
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

        let req = match Request::new(request_url, source_url, request_type, "GET") {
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

        if result.should_block() {
            let matched_filter = result.filter.as_ref().and_then(|f| f.raw_line.clone());
            tracing::event!(
                tracing::Level::INFO,
                "privacy-shield blocked request url={} source_domain={} request_type={} matched_filter={:?}",
                request_url,
                source_domain,
                request_type,
                matched_filter
            );
            let _ = self.telemetry_tx.try_send(BlockedEvent {
                tab_id,
                blocked_url: request_url.to_string(),
                source_domain,
                request_type: request_type.to_string(),
                matched_filter,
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
        let selectors: Vec<&str> = resources
            .hide_selectors
            .iter()
            .map(|s| s.as_str())
            .collect();
        Some(format!(
            "{} {{ display: none !important; }}",
            selectors.join(", ")
        ))
    }
}

/// Extract the registrable domain / host from a raw URL string.
pub fn extract_domain(raw_url: &str) -> String {
    let with_protocol = if raw_url.contains("://") {
        raw_url.to_string()
    } else {
        format!("https://{}", raw_url)
    };
    Url::parse(&with_protocol)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_string()))
        .unwrap_or_else(|| {
            raw_url
                .split("://")
                .last()
                .unwrap_or(raw_url)
                .split('/')
                .next()
                .unwrap_or(raw_url)
                .to_lowercase()
        })
}

/// Normalize a bare address-bar input into a full URL.
pub fn normalize_url_input(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return "https://docs.servo.org/architecture".to_string();
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return trimmed.to_string();
    }
    if trimmed.contains('.') && !trimmed.contains(' ') {
        return format!("https://{}", trimmed);
    }
    Url::parse_with_params("https://search.rustedge.local/", &[("q", trimmed)])
        .map(|u| u.to_string())
        .unwrap_or_else(|_| "https://search.rustedge.local/".to_string())
}

/// Classify a raw filter rule as `network` or `cosmetic`.
pub fn classify_rule_kind(raw: &str) -> &'static str {
    let trimmed = raw.trim();
    if trimmed.contains("##") || trimmed.contains("#@#") {
        "cosmetic"
    } else {
        "network"
    }
}

/// Determine whether the shield is active for a domain given global + per-site state.
pub fn is_shield_active_for_domain(
    domain: &str,
    global_enabled: bool,
    disabled_sites: &[String],
) -> bool {
    if !global_enabled {
        return false;
    }
    let lower = domain.to_lowercase();
    !disabled_sites.iter().any(|d| d.to_lowercase() == lower)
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

        let css = shield
            .cosmetic_css_for("https://example.org/article")
            .unwrap();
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

    #[test]
    fn test_extract_domain() {
        assert_eq!(
            extract_domain("https://stats.doubleclick.net/pixel.js"),
            "stats.doubleclick.net"
        );
        assert_eq!(extract_domain("doubleclick.net"), "doubleclick.net");
        assert_eq!(
            extract_domain("http://sub.example.com/path"),
            "sub.example.com"
        );
    }

    #[test]
    fn test_normalize_url_input() {
        assert_eq!(normalize_url_input("example.com"), "https://example.com");
        assert_eq!(
            normalize_url_input("https://already.com/x"),
            "https://already.com/x"
        );
        assert_eq!(
            normalize_url_input(""),
            "https://docs.servo.org/architecture"
        );
        assert_eq!(
            normalize_url_input("rust browser & servo"),
            "https://search.rustedge.local/?q=rust+browser+%26+servo"
        );
    }

    #[test]
    fn test_classify_rule_kind() {
        assert_eq!(classify_rule_kind("||doubleclick.net^"), "network");
        assert_eq!(classify_rule_kind("example.org##.ad-banner"), "cosmetic");
        assert_eq!(classify_rule_kind("example.org#@#.ad-banner"), "cosmetic");
    }

    #[test]
    fn test_is_shield_active_for_domain() {
        assert!(!is_shield_active_for_domain("example.org", false, &[]));
        assert!(is_shield_active_for_domain("example.org", true, &[]));
        assert!(!is_shield_active_for_domain(
            "example.org",
            true,
            &["example.org".to_string()]
        ));
        assert!(is_shield_active_for_domain(
            "other.org",
            true,
            &["example.org".to_string()]
        ));
    }
}

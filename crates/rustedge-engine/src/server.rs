//! Local HTTP server implementing the RustEdge browsing engine endpoints.

use crate::rewrite::{
    asset_url, escape_html, page_url, parse_search_results, render_error_page, render_search_page,
    rewrite_css_urls, rewrite_page_html, RewriteConfig,
};
use privacy_shield::{extract_domain, PrivacyShield};
use reqwest::blocking::Client;
use reqwest::header::{ACCEPT, CONTENT_TYPE};
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fmt;
use std::io::{Cursor, Read};
use std::net::{IpAddr, Ipv4Addr, ToSocketAddrs};
use std::ops::RangeInclusive;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};
use url::Url;

pub const DEFAULT_PORT_START: u16 = 47821;
pub const DEFAULT_PORT_END: u16 = 47830;

const MAX_HTML_BYTES: usize = 6 * 1024 * 1024;
const MAX_ASSET_BYTES: usize = 20 * 1024 * 1024;
const MAX_BODY_BYTES: usize = 1024 * 1024;
const MAX_TELEMETRY_EVENTS: usize = 300;
const WORKER_THREADS: usize = 8;
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 RustEdge/0.1.7";

/// Error returned when the local engine cannot start.
#[derive(Debug)]
pub enum EngineError {
    Bind(String),
    Client(String),
}

impl fmt::Display for EngineError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Bind(message) => write!(f, "Could not bind RustEdge engine: {message}"),
            Self::Client(message) => write!(f, "Could not initialize HTTP client: {message}"),
        }
    }
}

impl std::error::Error for EngineError {}

/// Handle returned to the host application. Dropping it leaves the server
/// worker threads running for the lifetime of the process.
#[derive(Debug, Clone)]
pub struct EngineHandle {
    pub port: u16,
    pub base_url: String,
    /// Per-process bearer token required by the local API endpoints. The desktop
    /// shell injects this into the UI so arbitrary websites cannot read the
    /// user's browsing telemetry or reconfigure the shield via localhost.
    pub token: String,
}

/// A telemetry event exposed to the RustEdge UI.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryEvent {
    pub id: String,
    pub timestamp: String,
    pub request_url: String,
    pub source_url: String,
    pub source_domain: String,
    pub request_type: String,
    pub matched_filter: Option<String>,
    pub action: String,
    pub reason: String,
}

#[derive(Debug, Clone)]
struct ConfigState {
    global_enabled: bool,
    cosmetic_enabled: bool,
    disabled_sites: HashSet<String>,
}

impl Default for ConfigState {
    fn default() -> Self {
        Self {
            global_enabled: true,
            cosmetic_enabled: true,
            disabled_sites: HashSet::new(),
        }
    }
}

#[derive(Debug, Clone)]
struct ConfigRequest {
    rules: Vec<String>,
    global_enabled: bool,
    cosmetic_enabled: bool,
    disabled_sites: Vec<String>,
}

struct Shared {
    shield: Arc<PrivacyShield>,
    config: Mutex<ConfigState>,
    telemetry: Mutex<Vec<TelemetryEvent>>,
    next_event_id: AtomicU64,
    client: Client,
    token: String,
}

impl Shared {
    fn new(shield: Arc<PrivacyShield>, client: Client, token: String) -> Self {
        Self {
            shield,
            config: Mutex::new(ConfigState::default()),
            telemetry: Mutex::new(Vec::new()),
            next_event_id: AtomicU64::new(1),
            client,
            token,
        }
    }

    fn record_resource_events(
        &self,
        source_url: &str,
        decisions: Vec<crate::rewrite::ResourceDecision>,
    ) {
        if decisions.is_empty() {
            return;
        }
        let source_domain = extract_domain(source_url);
        let timestamp = timestamp_now();
        let mut batch = Vec::with_capacity(decisions.len());
        for decision in decisions {
            let id = self.next_event_id.fetch_add(1, Ordering::Relaxed);
            batch.push(TelemetryEvent {
                id: format!("eng-{id}"),
                timestamp: timestamp.clone(),
                request_url: decision.url,
                source_url: source_url.to_string(),
                source_domain: source_domain.clone(),
                request_type: decision.request_type,
                matched_filter: decision.matched_filter,
                action: decision.action.to_string(),
                reason: decision.reason.to_string(),
            });
        }
        if let Ok(mut guard) = self.telemetry.lock() {
            batch.extend(guard.iter().cloned());
            batch.truncate(MAX_TELEMETRY_EVENTS);
            *guard = batch;
        }
    }
}

/// Start the local RustEdge engine server on the first available loopback port.
pub fn start_engine(
    shield: Arc<PrivacyShield>,
    port_range: RangeInclusive<u16>,
) -> Result<EngineHandle, EngineError> {
    let client = build_client()?;
    let token = make_token();
    let shared = Arc::new(Shared::new(shield, client, token.clone()));

    let mut last_error = String::from("no ports available");
    for port in port_range {
        match Server::http(("127.0.0.1", port)) {
            Ok(server) => {
                let server = Arc::new(server);
                for worker_index in 0..WORKER_THREADS {
                    let server = Arc::clone(&server);
                    let shared = Arc::clone(&shared);
                    let _ = thread::Builder::new()
                        .name(format!("rustedge-engine-{worker_index}"))
                        .spawn(move || worker_loop(&server, &shared));
                }
                return Ok(EngineHandle {
                    port,
                    base_url: format!("http://127.0.0.1:{port}"),
                    token,
                });
            }
            Err(error) => {
                last_error = error.to_string();
            }
        }
    }

    Err(EngineError::Bind(last_error))
}

fn make_token() -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(1);
    let nanos_a = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let nanos_b = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.subsec_nanos())
        .unwrap_or(0);
    let counter = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{nanos_a:x}{nanos_b:x}{:x}{counter:x}", std::process::id())
}

fn build_client() -> Result<Client, EngineError> {
    let redirect_policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 8 {
            attempt.error("too many redirects")
        } else if !is_public_url(attempt.url().as_str()) {
            attempt.error("redirect to non-public address blocked")
        } else {
            attempt.follow()
        }
    });

    Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(25))
        .connect_timeout(Duration::from_secs(10))
        .redirect(redirect_policy)
        .build()
        .map_err(|error| EngineError::Client(error.to_string()))
}

fn worker_loop(server: &Arc<Server>, shared: &Arc<Shared>) {
    loop {
        match server.recv_timeout(Duration::from_millis(500)) {
            Ok(Some(request)) => handle_request(request, shared),
            Ok(None) => {}
            Err(_) => break,
        }
    }
}

fn handle_request(mut request: Request, shared: &Arc<Shared>) {
    if *request.method() == Method::Options {
        let response = build_response(204, "text/plain; charset=utf-8", Vec::new(), &[], true);
        let _ = request.respond(response);
        return;
    }

    let raw_url = request.url().to_string();
    let (path, query) = match raw_url.split_once('?') {
        Some((path, query)) => (path.to_string(), parse_query(query)),
        None => (raw_url.clone(), HashMap::new()),
    };

    let authorized = request_header(&request, "X-RustEdge-Token")
        .map(|token| !shared.token.is_empty() && token == shared.token)
        .unwrap_or(false);
    let cors = authorized || path == "/health" || path == "/";
    let is_protected_api = matches!(
        (request.method(), path.as_str()),
        (Method::Get, "/telemetry")
            | (Method::Post, "/telemetry/clear")
            | (Method::Post, "/config")
            | (Method::Post, "/check")
    );
    if is_protected_api && !authorized {
        respond_json(
            request,
            401,
            false,
            &serde_json::json!({ "ok": false, "error": "Missing or invalid RustEdge engine token" }),
        );
        return;
    }

    match (request.method(), path.as_str()) {
        (Method::Get, "/health") => {
            let body = serde_json::json!({
                "ok": true,
                "engine": "rustedge-engine",
                "version": env!("CARGO_PKG_VERSION")
            });
            respond_json(request, 200, cors, &body);
        }
        (Method::Get, "/") => {
            let body = serde_json::json!({
                "engine": "rustedge-engine",
                "endpoints": ["/health", "/page?url=", "/search?q=", "/asset?url=", "/config", "/telemetry"]
            });
            respond_json(request, 200, cors, &body);
        }
        (Method::Get, "/telemetry") => {
            let limit = query
                .get("limit")
                .and_then(|v| v.parse::<usize>().ok())
                .unwrap_or(100)
                .min(MAX_TELEMETRY_EVENTS);
            let events = shared
                .telemetry
                .lock()
                .map(|guard| guard.iter().take(limit).cloned().collect::<Vec<_>>())
                .unwrap_or_default();
            respond_json(request, 200, cors, &events);
        }
        (Method::Post, "/telemetry/clear") => {
            if let Ok(mut guard) = shared.telemetry.lock() {
                guard.clear();
            }
            respond_json(request, 200, cors, &serde_json::json!({ "ok": true }));
        }
        (Method::Post, "/config") => {
            let mut body = String::new();
            let read_result = request
                .as_reader()
                .take(MAX_BODY_BYTES as u64)
                .read_to_string(&mut body);
            if let Err(error) = read_result {
                respond_json(
                    request,
                    400,
                    cors,
                    &serde_json::json!({ "ok": false, "error": format!("Could not read body: {error}") }),
                );
                return;
            }
            match parse_config_request(&body) {
                Ok(config) => match apply_config(shared, config) {
                    Ok(()) => respond_json(request, 200, cors, &serde_json::json!({ "ok": true })),
                    Err(error) => respond_json(
                        request,
                        500,
                        cors,
                        &serde_json::json!({ "ok": false, "error": error }),
                    ),
                },
                Err(error) => respond_json(
                    request,
                    400,
                    cors,
                    &serde_json::json!({ "ok": false, "error": error }),
                ),
            }
        }
        (Method::Post, "/check") => {
            let mut body = String::new();
            if let Err(error) = request
                .as_reader()
                .take(MAX_BODY_BYTES as u64)
                .read_to_string(&mut body)
            {
                respond_json(
                    request,
                    400,
                    cors,
                    &serde_json::json!({ "ok": false, "error": format!("Could not read body: {error}") }),
                );
                return;
            }
            match check_request_endpoint(shared, &body) {
                Ok(result) => respond_json(request, 200, cors, &result),
                Err(error) => respond_json(
                    request,
                    400,
                    cors,
                    &serde_json::json!({ "ok": false, "error": error }),
                ),
            }
        }
        (Method::Get, "/search") => {
            let query_text = query.get("q").cloned().unwrap_or_default();
            handle_search(request, shared, query_text.trim(), cors);
        }
        (Method::Get, "/page") => {
            let target = query.get("url").cloned().unwrap_or_default();
            let reader = query
                .get("reader")
                .map(|value| value == "1" || value == "true")
                .unwrap_or(false);
            handle_page(request, shared, &target, reader, cors);
        }
        (Method::Get, "/asset") => {
            let target = query.get("url").cloned().unwrap_or_default();
            let source = query.get("src").map(String::as_str);
            let request_type = query.get("type").map(String::as_str);
            handle_asset(request, shared, &target, source, request_type, cors);
        }
        _ => respond_json(
            request,
            404,
            cors,
            &serde_json::json!({ "ok": false, "error": "Unknown RustEdge engine endpoint" }),
        ),
    }
}

fn request_header(request: &Request, name: &str) -> Option<String> {
    request.headers().iter().find_map(|header| {
        if header.field.as_str().as_str().eq_ignore_ascii_case(name) {
            Some(header.value.as_str().to_string())
        } else {
            None
        }
    })
}

fn parse_config_request(body: &str) -> Result<ConfigRequest, String> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawConfig {
        #[serde(default)]
        rules: Vec<String>,
        #[serde(default = "default_true")]
        global_enabled: bool,
        #[serde(default = "default_true")]
        cosmetic_enabled: bool,
        #[serde(default)]
        disabled_sites: Vec<String>,
    }
    fn default_true() -> bool {
        true
    }
    let raw: RawConfig =
        serde_json::from_str(body).map_err(|error| format!("Invalid config JSON: {error}"))?;
    Ok(ConfigRequest {
        rules: raw.rules,
        global_enabled: raw.global_enabled,
        cosmetic_enabled: raw.cosmetic_enabled,
        disabled_sites: raw
            .disabled_sites
            .into_iter()
            .map(|domain| domain.trim().to_lowercase())
            .filter(|domain| !domain.is_empty())
            .collect(),
    })
}

fn apply_config(shared: &Arc<Shared>, config: ConfigRequest) -> Result<(), String> {
    shared
        .shield
        .set_filter_rules(&config.rules)
        .map_err(|error| error.to_string())?;
    shared
        .shield
        .set_global_enabled(config.global_enabled)
        .map_err(|error| error.to_string())?;

    let new_disabled: HashSet<String> = config.disabled_sites.into_iter().collect();
    let old_disabled = shared
        .config
        .lock()
        .map(|guard| guard.disabled_sites.clone())
        .unwrap_or_default();

    for domain in new_disabled.difference(&old_disabled) {
        let _ = shared.shield.set_site_enabled(domain, false);
    }
    for domain in old_disabled.difference(&new_disabled) {
        let _ = shared.shield.set_site_enabled(domain, true);
    }

    if let Ok(mut guard) = shared.config.lock() {
        guard.global_enabled = config.global_enabled;
        guard.cosmetic_enabled = config.cosmetic_enabled;
        guard.disabled_sites = new_disabled;
    }
    Ok(())
}

fn check_request_endpoint(shared: &Arc<Shared>, body: &str) -> Result<serde_json::Value, String> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct CheckRequest {
        request_url: String,
        source_url: String,
        #[serde(default = "default_request_type")]
        request_type: String,
    }
    fn default_request_type() -> String {
        "script".to_string()
    }

    let raw: CheckRequest =
        serde_json::from_str(body).map_err(|error| format!("Invalid JSON: {error}"))?;
    let source_domain = extract_domain(&raw.source_url);
    let config = shared
        .config
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();

    let (blocked, matched_filter, reason) = if !config.global_enabled {
        (false, None, "shield_global_off")
    } else if config.disabled_sites.contains(&source_domain) {
        (false, None, "site_exception")
    } else {
        let decision =
            shared
                .shield
                .check_request(&raw.request_url, &raw.source_url, &raw.request_type);
        let reason = if decision.blocked {
            "rule_match"
        } else {
            "clean_asset"
        };
        (decision.blocked, decision.matched_filter, reason)
    };

    Ok(serde_json::json!({
        "blocked": blocked,
        "matchedFilter": matched_filter,
        "reason": reason
    }))
}

fn handle_page(request: Request, shared: &Arc<Shared>, target: &str, reader: bool, cors: bool) {
    let logical_url = target.trim().to_string();
    let nonce = make_nonce();

    if !is_public_url(&logical_url) {
        let html = render_error_page(
            "This address cannot be opened",
            "RustEdge only loads public http(s) websites through its privacy engine. Localhost, private-network, and non-HTTP addresses are blocked to prevent server-side request forgery.",
            &logical_url,
            &nonce,
        );
        respond_page(request, &html, &nonce, &logical_url, false, cors);
        return;
    }

    if let Some(query) = search_query_from_url(&logical_url) {
        handle_search_with_query(request, shared, &query, nonce, cors);
        return;
    }

    let fetched = match fetch_resource(
        shared,
        &logical_url,
        "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
        MAX_HTML_BYTES,
    ) {
        Ok(fetched) => fetched,
        Err(message) => {
            let html = render_error_page("Page unavailable", &message, &logical_url, &nonce);
            respond_page(request, &html, &nonce, &logical_url, false, cors);
            return;
        }
    };

    let content_type_lower = fetched.content_type.to_ascii_lowercase();
    let is_html = content_type_lower.contains("text/html")
        || content_type_lower.contains("application/xhtml+xml")
        || content_type_lower.trim().is_empty();
    let is_plain_text = content_type_lower.contains("text/plain");

    if !is_html && !is_plain_text {
        let html = render_error_page(
            "Unsupported content",
            &format!(
                "The destination returned '{}' instead of an HTML page. RustEdge's privacy engine currently renders web pages and plain text.",
                fetched.content_type
            ),
            &fetched.final_url,
            &nonce,
        );
        respond_page(request, &html, &nonce, &fetched.final_url, false, cors);
        return;
    }

    let page_url = fetched.final_url.clone();
    let decoded = decode_body(&fetched.body, &fetched.content_type);
    let config_snapshot = shared
        .config
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();

    let cosmetic_css = if config_snapshot.cosmetic_enabled
        && shared.shield.is_active_for(&extract_domain(&page_url))
    {
        shared.shield.cosmetic_css_for(&page_url)
    } else {
        None
    };

    let html = if is_plain_text {
        let safe = format!(
            "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"rustedge-url\" content=\"{}\"><title>{}</title></head><body><pre style=\"white-space:pre-wrap;word-break:break-word;font-family:Consolas,monospace;padding:18px;\">{}</pre><script nonce=\"{}\">(function(){{try{{var m=document.querySelector('meta[name=\"rustedge-url\"]');window.parent.postMessage({{source:'rustedge-engine',type:'navigate',url:m?m.getAttribute('content'):'',title:document.title||''}},'*');}}catch(e){{}}}})();</script></body></html>",
            escape_html(&page_url),
            escape_html(&page_url),
            escape_html(&decoded),
            escape_html(&nonce)
        );
        shared.record_resource_events(&page_url, Vec::new());
        safe
    } else {
        let config = RewriteConfig {
            shield: &shared.shield,
            page_url: &page_url,
            global_enabled: config_snapshot.global_enabled,
            cosmetic_enabled: config_snapshot.cosmetic_enabled,
            disabled_sites: &config_snapshot.disabled_sites,
            cosmetic_css,
            reader_mode: reader,
            nonce: &nonce,
        };
        let (rewritten, events) = rewrite_page_html(&decoded, &page_url, &config);
        shared.record_resource_events(&page_url, events);
        rewritten
    };

    respond_page(request, &html, &nonce, &page_url, false, cors);
}

fn handle_search(request: Request, shared: &Arc<Shared>, query: &str, cors: bool) {
    let nonce = make_nonce();
    handle_search_with_query(request, shared, query, nonce, cors);
}

fn handle_search_with_query(
    request: Request,
    shared: &Arc<Shared>,
    query: &str,
    nonce: String,
    cors: bool,
) {
    let query = query.trim();
    if query.is_empty() {
        let html = render_search_page(
            "",
            &[],
            Some("Type a query above to search the web through RustEdge."),
            &nonce,
        );
        respond_page(
            request,
            &html,
            &nonce,
            "https://duckduckgo.com/",
            true,
            cors,
        );
        return;
    }

    let encoded = urlencoding::encode(query);
    let candidates = [
        format!("https://html.duckduckgo.com/html/?q={encoded}"),
        format!("https://lite.duckduckgo.com/lite/?q={encoded}"),
    ];

    let mut results = Vec::new();
    let mut notice: Option<String> = None;
    for url in candidates {
        match fetch_resource(
            shared,
            &url,
            "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
            MAX_HTML_BYTES,
        ) {
            Ok(fetched) => {
                let text = decode_body(&fetched.body, &fetched.content_type);
                let parsed = parse_search_results(&text);
                if parsed.is_empty() {
                    notice = Some(
                        "The search provider returned no readable results; trying a fallback."
                            .to_string(),
                    );
                } else {
                    results = parsed;
                    notice = None;
                    break;
                }
            }
            Err(error) => {
                notice = Some(format!("Search request failed: {error}"));
            }
        }
    }

    let logical_url = format!("https://duckduckgo.com/?q={encoded}");
    let html = render_search_page(query, &results, notice.as_deref(), &nonce);
    respond_page(request, &html, &nonce, &logical_url, true, cors);
}

fn handle_asset(
    request: Request,
    shared: &Arc<Shared>,
    target: &str,
    source: Option<&str>,
    request_type: Option<&str>,
    cors: bool,
) {
    let target = target.trim();
    if !is_public_url(target) {
        respond_text(request, 400, "Blocked asset destination", cors);
        return;
    }

    let source_url = source
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(target);
    let request_type = request_type
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("image");
    let config = shared
        .config
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let source_domain = extract_domain(source_url);
    let (blocked, matched_filter, reason) = if !config.global_enabled {
        (false, None, "shield_global_off")
    } else if config.disabled_sites.contains(&source_domain) {
        (false, None, "site_exception")
    } else {
        let decision = shared
            .shield
            .check_request(target, source_url, request_type);
        (
            decision.blocked,
            decision.matched_filter,
            if decision.blocked {
                "rule_match"
            } else {
                "clean_asset"
            },
        )
    };
    if blocked {
        shared.record_resource_events(
            source_url,
            vec![crate::rewrite::ResourceDecision {
                url: target.to_string(),
                request_type: request_type.to_string(),
                action: "blocked",
                reason,
                matched_filter: matched_filter.clone(),
            }],
        );
        respond_text(request, 403, "Blocked by RustEdge Privacy Shield", cors);
        return;
    }

    let fetched = match fetch_resource(shared, target, "*/*", MAX_ASSET_BYTES) {
        Ok(fetched) => fetched,
        Err(error) => {
            respond_text(request, 502, &error, cors);
            return;
        }
    };

    let content_type_lower = fetched.content_type.to_ascii_lowercase();
    let looks_like_css = content_type_lower.contains("text/css") || {
        Url::parse(&fetched.final_url)
            .ok()
            .and_then(|url| {
                url.path().rsplit('/').next().and_then(|name| {
                    name.rsplit_once('.')
                        .map(|(_, ext)| ext.eq_ignore_ascii_case("css"))
                })
            })
            .unwrap_or(false)
    };

    if looks_like_css {
        let css = decode_body(&fetched.body, &fetched.content_type);
        let css_source = source
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or(&fetched.final_url);
        let rewritten = rewrite_css_urls(&css, &fetched.final_url, Some(css_source));
        let response = build_response(
            200,
            "text/css; charset=utf-8",
            rewritten.into_bytes(),
            &[(
                "Content-Security-Policy",
                "default-src 'none'; style-src 'unsafe-inline'".to_string(),
            )],
            cors,
        );
        let _ = request.respond(response);
    } else {
        let safe_content_type = if fetched.content_type.trim().is_empty() {
            "application/octet-stream"
        } else {
            fetched.content_type.as_str()
        };
        let response = build_response(
            200,
            safe_content_type,
            fetched.body,
            &[(
                "Content-Security-Policy",
                "default-src 'none'; img-src data:; style-src 'unsafe-inline'".to_string(),
            )],
            cors,
        );
        let _ = request.respond(response);
    }
}

#[derive(Debug)]
struct Fetched {
    body: Vec<u8>,
    final_url: String,
    content_type: String,
}

fn fetch_resource(
    shared: &Arc<Shared>,
    url: &str,
    accept: &str,
    max_bytes: usize,
) -> Result<Fetched, String> {
    if !is_public_url(url) {
        return Err(
            "RustEdge blocks localhost, private-network, and non-HTTP destinations.".to_string(),
        );
    }
    if !hostname_resolves_to_public(url) {
        return Err("The destination resolves to a private or loopback address.".to_string());
    }

    let response = shared
        .client
        .get(url)
        .header(ACCEPT, accept)
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .map_err(|error| friendly_network_error(&error))?;

    let final_url = response.url().to_string();
    if !is_public_url(&final_url) {
        return Err("The destination redirected to a blocked address.".to_string());
    }

    let status = response.status();
    if !status.is_success() {
        return Err(format!("The site returned HTTP {}.", status.as_u16()));
    }

    if let Some(length) = response.content_length() {
        if length > max_bytes as u64 {
            return Err("The response is too large for the RustEdge engine.".to_string());
        }
    }

    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();

    let mut body = Vec::new();
    response
        .take(max_bytes as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|error| format!("Failed to read the response: {error}"))?;
    if body.len() > max_bytes {
        return Err("The response is too large for the RustEdge engine.".to_string());
    }

    Ok(Fetched {
        body,
        final_url,
        content_type,
    })
}

fn friendly_network_error(error: &reqwest::Error) -> String {
    if error.is_timeout() {
        "The site took too long to respond.".to_string()
    } else if error.is_connect() {
        "Could not connect to the site. Check your internet connection or the address.".to_string()
    } else if error.is_redirect() {
        "The site redirected to a blocked or invalid address.".to_string()
    } else {
        format!("Network error: {error}")
    }
}

fn decode_body(body: &[u8], content_type: &str) -> String {
    let charset = content_type.split(';').skip(1).find_map(|part| {
        let part = part.trim();
        let lower = part.to_ascii_lowercase();
        lower.strip_prefix("charset=").map(|label| {
            label
                .trim_matches('"')
                .trim_matches('\'')
                .trim()
                .to_string()
        })
    });

    if let Some(label) = charset {
        if let Some(encoding) = encoding_rs::Encoding::for_label(label.as_bytes()) {
            let (decoded, _, _) = encoding.decode(body);
            return decoded.into_owned();
        }
    }
    let (decoded, _, _) = encoding_rs::UTF_8.decode(body);
    decoded.into_owned()
}

/// Returns true when the URL is a public http(s) destination.
pub fn is_public_url(raw: &str) -> bool {
    let Ok(url) = Url::parse(raw) else {
        return false;
    };
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
    if host_lower.is_empty()
        || host_lower == "localhost"
        || host_lower.ends_with(".localhost")
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
    {
        return false;
    }
    if let Ok(ip) = host_lower.parse::<IpAddr>() {
        return is_public_ip(ip);
    }
    true
}

/// Resolve hostnames before fetching and reject any destination whose DNS
/// records point at private, loopback, link-local, or reserved addresses.
/// Literal IP addresses were already validated by `is_public_url`.
fn hostname_resolves_to_public(raw: &str) -> bool {
    let Ok(url) = Url::parse(raw) else {
        return false;
    };
    let Some(host) = url.host_str() else {
        return false;
    };
    if host.parse::<IpAddr>().is_ok() {
        return true;
    }
    let port = url.port_or_known_default().unwrap_or(443);
    // If DNS fails to return records, let the HTTP client produce the normal
    // network error message instead of claiming an SSRF attempt.
    match (host, port).to_socket_addrs() {
        Ok(addrs) => addrs.into_iter().all(|addr| is_public_ip(addr.ip())),
        Err(_) => true,
    }
}

fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_ipv4(v4),
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_public_ipv4(mapped);
            }
            !(v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || v6.is_unique_local()
                || v6.is_unicast_link_local())
        }
    }
}

fn is_public_ipv4(ip: Ipv4Addr) -> bool {
    let octets = ip.octets();
    let shared_carrier_nat = octets[0] == 100 && (octets[1] & 0b1100_0000) == 64;
    !(ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || shared_carrier_nat
        || octets[0] == 0
        || octets[0] >= 240)
}

/// Extract a search query from a supported search engine URL.
pub fn search_query_from_url(raw: &str) -> Option<String> {
    let url = Url::parse(raw).ok()?;
    let host = url.host_str()?.to_ascii_lowercase();
    let is_search_host = host == "duckduckgo.com"
        || host.ends_with(".duckduckgo.com")
        || host == "www.bing.com"
        || host == "www.google.com"
        || host == "search.yahoo.com";
    if !is_search_host {
        return None;
    }
    let query = url
        .query_pairs()
        .find(|(key, _)| key == "q")
        .map(|(_, value)| value.into_owned())?;
    if query.trim().is_empty() {
        None
    } else {
        Some(query)
    }
}

fn parse_query(raw: &str) -> HashMap<String, String> {
    url::form_urlencoded::parse(raw.as_bytes())
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect()
}

fn make_nonce() -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(1);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let counter = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{nanos:x}{counter:x}")
}

fn timestamp_now() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
        % 86_400;
    format!(
        "{:02}:{:02}:{:02}",
        secs / 3600,
        (secs % 3600) / 60,
        secs % 60
    )
}

fn build_response(
    status: u16,
    content_type: &str,
    body: Vec<u8>,
    extra_headers: &[(&str, String)],
    allow_cors: bool,
) -> Response<Cursor<Vec<u8>>> {
    let mut response = Response::from_data(body).with_status_code(StatusCode(status));
    let mut headers: Vec<(&str, String)> = vec![
        ("Content-Type", content_type.to_string()),
        (
            "Access-Control-Allow-Methods",
            "GET, POST, OPTIONS".to_string(),
        ),
        (
            "Access-Control-Allow-Headers",
            "Content-Type, X-RustEdge-Token".to_string(),
        ),
        ("X-Content-Type-Options", "nosniff".to_string()),
        ("Cache-Control", "no-store".to_string()),
    ];
    if allow_cors {
        headers.push(("Access-Control-Allow-Origin", "*".to_string()));
    }
    headers.extend(extra_headers.iter().map(|(k, v)| (*k, v.clone())));
    for (name, value) in headers {
        if let Ok(header) = Header::from_bytes(name.as_bytes().to_vec(), value.as_bytes().to_vec())
        {
            response.add_header(header);
        }
    }
    response
}

fn respond_json<T: Serialize>(request: Request, status: u16, allow_cors: bool, value: &T) {
    match serde_json::to_vec(value) {
        Ok(body) => {
            let response = build_response(
                status,
                "application/json; charset=utf-8",
                body,
                &[],
                allow_cors,
            );
            let _ = request.respond(response);
        }
        Err(_) => respond_text(request, 500, "JSON serialization error", allow_cors),
    }
}

fn respond_text(request: Request, status: u16, message: &str, allow_cors: bool) {
    let response = build_response(
        status,
        "text/plain; charset=utf-8",
        message.as_bytes().to_vec(),
        &[],
        allow_cors,
    );
    let _ = request.respond(response);
}

fn respond_page(
    request: Request,
    html: &str,
    nonce: &str,
    logical_url: &str,
    allow_self_form: bool,
    allow_cors: bool,
) {
    let form_action = if allow_self_form { "'self'" } else { "'none'" };
    let csp = format!(
        "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'nonce-{nonce}'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action {form_action}; base-uri 'none'"
    );
    let headers = vec![
        ("Content-Security-Policy", csp),
        ("Referrer-Policy", "no-referrer".to_string()),
        ("X-RustEdge-Url", logical_url.to_string()),
    ];
    let response = build_response(
        200,
        "text/html; charset=utf-8",
        html.as_bytes().to_vec(),
        &headers,
        allow_cors,
    );
    let _ = request.respond(response);
}

#[allow(dead_code)]
fn _keep_imports_used() {
    let _ = asset_url("https://example.com/");
    let _ = page_url("https://example.com/", false);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write as _;
    use std::net::TcpStream;

    fn raw_http(port: u16, method: &str, path: &str, body: &str, token: Option<&str>) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("connect engine");
        let token_header = token
            .map(|value| format!("X-RustEdge-Token: {value}\r\n"))
            .unwrap_or_default();
        let request = format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\n{token_header}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(request.as_bytes()).expect("write request");
        let mut response = String::new();
        stream.read_to_string(&mut response).expect("read response");
        response
    }

    #[test]
    fn serves_health_and_check_endpoints() {
        let temp_db = std::env::temp_dir().join("rustedge_engine_server_test.redb");
        let _ = std::fs::remove_file(&temp_db);
        let (shield, _rx) =
            PrivacyShield::new(&temp_db, &["||doubleclick.net^".to_string()]).unwrap();
        let handle = start_engine(Arc::new(shield), 47_900..=47_919).expect("start engine");
        let token = handle.token.as_str();

        let health = raw_http(handle.port, "GET", "/health", "", None);
        assert!(health.contains("200 OK"));
        assert!(health.contains("\"ok\":true"));
        assert!(health.contains("Access-Control-Allow-Origin: *"));

        let unauthorized = raw_http(handle.port, "GET", "/telemetry", "", None);
        assert!(unauthorized.contains("401 Unauthorized"));
        assert!(!unauthorized.contains("Access-Control-Allow-Origin: *"));

        let blocked = raw_http(
            handle.port,
            "POST",
            "/check",
            r#"{"requestUrl":"https://stats.doubleclick.net/pixel.js","sourceUrl":"https://example.org/","requestType":"script"}"#,
            Some(token),
        );
        assert!(blocked.contains("\"blocked\":true"));
        assert!(blocked.contains("||doubleclick.net^"));
        assert!(blocked.contains("Access-Control-Allow-Origin: *"));

        let page = raw_http(
            handle.port,
            "GET",
            "/page?url=http%3A%2F%2Flocalhost%2F",
            "",
            None,
        );
        assert!(page.contains("This address cannot be opened"));
        assert!(!page.contains("Access-Control-Allow-Origin: *"));

        let telemetry = raw_http(handle.port, "GET", "/telemetry", "", Some(token));
        assert!(telemetry.contains("200 OK"));

        let _ = std::fs::remove_file(&temp_db);
    }

    #[test]
    fn blocks_local_and_private_destinations() {
        assert!(is_public_url("https://www.rust-lang.org/"));
        assert!(!is_public_url("http://localhost:8080/"));
        assert!(!is_public_url("http://127.0.0.1/"));
        assert!(!is_public_url("http://10.0.0.1/"));
        assert!(!is_public_url("http://192.168.1.20/"));
        assert!(!is_public_url("http://169.254.169.254/latest/meta-data"));
        assert!(!is_public_url("file:///C:/Windows/win.ini"));
        assert!(!is_public_url("javascript:alert(1)"));
        assert!(!is_public_url("https://user:pass@example.com/"));
    }

    #[test]
    fn parses_queries_and_search_urls() {
        let query = parse_query("url=https%3A%2F%2Fexample.com%2F&reader=1");
        assert_eq!(
            query.get("url").map(String::as_str),
            Some("https://example.com/")
        );
        assert_eq!(query.get("reader").map(String::as_str), Some("1"));
        assert_eq!(
            search_query_from_url("https://duckduckgo.com/?q=rust+browser").as_deref(),
            Some("rust browser")
        );
        assert_eq!(search_query_from_url("https://example.com/?q=rust"), None);
    }
}

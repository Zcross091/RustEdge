//! Native desktop window for RustEdge powered by `tao`, `wry` (WebView2 on Windows),
//! `privacy-shield`, and the local `rustedge-engine` browsing proxy.
//!
//! Serves the Vite production build (`dist/`) embedded directly inside the executable
//! so `RustEdge.exe` runs as a single standalone file with no external runtime folder.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use include_dir::{include_dir, Dir};
use privacy_shield::PrivacyShield;
use std::borrow::Cow;
use std::path::PathBuf;
use std::sync::Arc;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::http::{header::CONTENT_TYPE, Response, StatusCode};
use wry::WebViewBuilder;

static DIST_DIR: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../../dist");

const DEFAULT_RULES: &[&str] = &[
    "||doubleclick.net^",
    "||googlesyndication.com^",
    "||google-analytics.com^",
    "||googletagmanager.com^",
    "||adservice.google.com^",
    "||facebook.net^",
    "||adnxs.com^",
    "||taboola.com^",
    "||outbrain.com^",
    "||criteo.com^",
    "||scorecardresearch.com^",
    "||hotjar.com^",
    "||segment.io^",
    "||mixpanel.com^",
    "||amplitude.com^",
    "||clarity.ms^",
    "||bat.bing.com^",
    "||amazon-adsystem.com^",
    "||quantserve.com^",
    "||adsrvr.org^",
    "||pubmatic.com^",
    "##.ad-banner",
    "##.adsbygoogle",
];

fn content_type_for(path: &str) -> &'static str {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        "application/javascript; charset=utf-8"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".json") {
        "application/json; charset=utf-8"
    } else if lower.ends_with(".woff2") {
        "font/woff2"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else {
        "application/octet-stream"
    }
}

fn shield_db_path() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("RustEdge");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("privacy_shield.redb")
}

fn start_privacy_engine() -> Option<rustedge_engine::EngineHandle> {
    let rules: Vec<String> = DEFAULT_RULES.iter().map(|s| s.to_string()).collect();

    let primary = PrivacyShield::new(shield_db_path(), &rules);
    let (shield, _telemetry_rx) = match primary {
        Ok(pair) => pair,
        Err(error) => {
            eprintln!("RustEdge: primary shield store unavailable ({error}), using temp store");
            let fallback_db = std::env::temp_dir().join("rustedge_privacy_shield.redb");
            PrivacyShield::new(fallback_db, &rules).ok()?
        }
    };

    match rustedge_engine::start_engine(
        Arc::new(shield),
        rustedge_engine::DEFAULT_PORT_START..=rustedge_engine::DEFAULT_PORT_END,
    ) {
        Ok(handle) => Some(handle),
        Err(error) => {
            eprintln!("RustEdge: {error}");
            None
        }
    }
}

fn main() -> wry::Result<()> {
    // Reduce Chromium/WebView2 bloat: disable background throttling overhead and
    // unnecessary process features where the runtime supports command-line switches.
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--disable-features=msEdgeOfferTranslate,msEdgeAccountSignIn,msShoppingAssistant,msEdgeSidebar --disable-background-networking --disable-component-update --disable-domain-reliability --disable-sync --disk-cache-size=67108864");

    // Start the real Rust browsing engine (privacy-shield + reqwest + lol_html).
    // The engine stays alive for the process lifetime on its own worker threads.
    let engine = start_privacy_engine();
    let auth_script = engine
        .as_ref()
        .map(|handle| format!("window.__RUSTEDGE_ENGINE_TOKEN__ = \"{}\";", handle.token))
        .unwrap_or_default();

    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("RustEdge")
        .with_inner_size(LogicalSize::new(1280.0, 820.0))
        .with_min_inner_size(LogicalSize::new(720.0, 480.0))
        .build(&event_loop)
        .expect("Failed to create RustEdge window");

    // Single WebView2 for the entire app (React UI + engine-proxied content iframe)
    let _webview = WebViewBuilder::new()
        .with_background_color((0x1B, 0x1B, 0x1B, 0xFF))
        .with_initialization_script(auth_script)
        .with_custom_protocol("rustedge".to_string(), move |_id, request| {
            let raw_path = request.uri().path().trim_start_matches('/');

            // Reject parent-directory traversal segments.
            let safe = !raw_path.split('/').any(|seg| seg == "..");
            let lookup = if !safe || raw_path.is_empty() {
                "index.html"
            } else {
                raw_path
            };

            let file = DIST_DIR
                .get_file(lookup)
                .or_else(|| DIST_DIR.get_file("index.html"));

            match file {
                Some(entry) => {
                    let mime = content_type_for(entry.path().to_str().unwrap_or(lookup));
                    Response::builder()
                        .status(StatusCode::OK)
                        .header(CONTENT_TYPE, mime)
                        .body(Cow::Borrowed(entry.contents()))
                        .unwrap()
                }
                None => Response::builder()
                    .status(StatusCode::NOT_FOUND)
                    .header(CONTENT_TYPE, "text/plain; charset=utf-8")
                    .body(Cow::Borrowed(b"Not Found" as &[u8]))
                    .unwrap(),
            }
        })
        .with_url("rustedge://localhost/index.html")
        .build(&window)?;

    event_loop.run(move |event, _, control_flow| {
        let _keep_engine_alive = &engine;
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
    });
}

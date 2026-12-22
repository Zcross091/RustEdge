//! Native desktop window for RustEdge powered by `tao`, `wry` (WebView2 on Windows),
//! and the `privacy-shield` crate.
//!
//! Serves the Vite production build (`dist/`) embedded directly inside the executable
//! so `RustEdge.exe` runs as a single standalone file with no external runtime folder.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use include_dir::{include_dir, Dir};
use privacy_shield::PrivacyShield;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::path::PathBuf;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::http::{header::CONTENT_TYPE, Response, StatusCode};
use wry::WebViewBuilder;

static DIST_DIR: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../../dist");

const DEFAULT_RULES: &[&str] = &[
    "||doubleclick.net^",
    "||google-analytics.com^",
    "||googlesyndication.com^",
    "||adservice.google.com^",
    "news.rustwire.dev##.ad-banner",
    "news.rustwire.dev##.sponsored-card",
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

/// IPC message types for browser control
#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload")]
enum IpcMessage {
    GetMemory,
    GetUrl,
    GetTitle,
    // Navigation is handled by React via iframe directly
    // but we can expose these for future native navigation
    Navigate { url: String },
    Reload,
    GoBack,
    GoForward,
}

fn main() -> wry::Result<()> {
    // Reduce Chromium/WebView2 bloat: disable background throttling overhead and
    // unnecessary process features where the runtime supports command-line switches.
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--disable-features=msEdgeOfferTranslate,msEdgeAccountSignIn,msShoppingAssistant,msEdgeSidebar --disable-background-networking --disable-component-update --disable-domain-reliability --disable-sync --disk-cache-size=67108864");

    // Initialize the real Rust privacy-shield engine with local redb persistence.
    let rules: Vec<String> = DEFAULT_RULES.iter().map(|s| s.to_string()).collect();
    let _shield = PrivacyShield::new(shield_db_path(), &rules).ok();

    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("RustEdge")
        .with_inner_size(LogicalSize::new(1280.0, 820.0))
        .with_min_inner_size(LogicalSize::new(720.0, 480.0))
        .build(&event_loop)
        .expect("Failed to create RustEdge window");

    // Single WebView2 for the entire app (React UI + content iframe)
    let _webview = WebViewBuilder::new()
        .with_background_color((0x1B, 0x1B, 0x1B, 0xFF))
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
        // Set up IPC handler for browser utilities
        .with_ipc_handler(move |request| {
            let body = request.body();
            if let Ok(msg) = serde_json::from_str::<IpcMessage>(body) {
                // Note: In wry 0.53, the IPC handler runs in the context of the WebView2
                // We can't directly call evaluate_script here because we don't have the WebView handle
                // The response mechanism would need a callback, but wry's IPC is fire-and-forget
                // For now, the React side will handle navigation directly via iframe
                // We only provide memory info which can be obtained from the page context
                match msg {
                    IpcMessage::GetMemory => {
                        // Memory info will be fetched by React via performance.memory in the iframe
                    }
                    IpcMessage::GetUrl => {
                        // URL will be obtained by React from iframe.contentWindow.location.href
                    }
                    IpcMessage::GetTitle => {
                        // Title will be obtained by React from iframe.contentDocument.title
                    }
                    IpcMessage::Navigate { .. }
                    | IpcMessage::Reload
                    | IpcMessage::GoBack
                    | IpcMessage::GoForward => {
                        // Navigation handled by React via iframe
                    }
                }
            }
        })
        .build(&window)?;

    event_loop.run(move |event, _, control_flow| {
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

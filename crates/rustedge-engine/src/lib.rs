//! RustEdge's privacy-first browsing engine.
//!
//! Fetches pages and search results server-side (in Rust) without JavaScript,
//! cookies, referrers, or persistent sessions, filters requests through
//! `privacy-shield`, and serves sanitized HTML back to the browser shell.

mod rewrite;
mod server;

pub use rewrite::{
    asset_url, page_url, parse_search_results, rewrite_css_urls, rewrite_page_html, SearchResult,
};
pub use server::{
    is_public_url, search_query_from_url, start_engine, EngineError, EngineHandle, TelemetryEvent,
    DEFAULT_PORT_END, DEFAULT_PORT_START,
};

//! HTML sanitization, resource URL rewriting, CSS URL rewriting, and
//! search-result parsing for the RustEdge browsing engine.

use lol_html::html_content::ContentType;
use lol_html::{element, end, rewrite_str, text, RewriteStrSettings};
use privacy_shield::{extract_domain, PrivacyShield};
use std::cell::{Cell, RefCell};
use std::collections::HashSet;
use std::rc::Rc;
use url::Url;

/// Result of checking a subresource against the privacy shield.
#[derive(Debug, Clone)]
pub struct ResourceDecision {
    pub url: String,
    pub request_type: String,
    pub action: &'static str,
    pub reason: &'static str,
    pub matched_filter: Option<String>,
}

/// Configuration snapshot used while rewriting one page.
pub struct RewriteConfig<'a> {
    pub shield: &'a PrivacyShield,
    pub page_url: &'a str,
    pub global_enabled: bool,
    pub cosmetic_enabled: bool,
    pub disabled_sites: &'a HashSet<String>,
    pub cosmetic_css: Option<String>,
    pub reader_mode: bool,
    pub nonce: &'a str,
}

struct RewriteCtx<'a> {
    cfg: &'a RewriteConfig<'a>,
    base_url: String,
    events: Vec<ResourceDecision>,
}

impl<'a> RewriteCtx<'a> {
    fn evaluate(&mut self, target_url: &str, request_type: &str, always_record: bool) -> bool {
        let page_domain = extract_domain(self.cfg.page_url);
        let blocked;
        let reason;
        let matched_filter;

        if !self.cfg.global_enabled {
            blocked = false;
            reason = "shield_global_off";
            matched_filter = None;
        } else if self.cfg.disabled_sites.contains(&page_domain) {
            blocked = false;
            reason = "site_exception";
            matched_filter = None;
        } else {
            let decision =
                self.cfg
                    .shield
                    .check_request(target_url, self.cfg.page_url, request_type);
            blocked = decision.blocked;
            matched_filter = decision.matched_filter;
            reason = if blocked { "rule_match" } else { "clean_asset" };
        }

        // Always surface blocked requests. Allowed requests are recorded when
        // the resource is actually proxied; stripped scripts only record blocks.
        if always_record || blocked {
            self.events.push(ResourceDecision {
                url: target_url.to_string(),
                request_type: request_type.to_string(),
                action: if blocked { "blocked" } else { "allowed" },
                reason,
                matched_filter,
            });
        }

        blocked
    }
}

/// Resolve a possibly relative URL against `base_url`, returning only http(s)
/// URLs. Fragment-only and non-http(s) links return `None`.
pub fn resolve_http_url(base_url: &str, raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("data:") {
        return None;
    }
    let base = Url::parse(base_url).ok()?;
    let joined = base.join(trimmed).ok()?;
    match joined.scheme() {
        "http" | "https" => Some(joined.to_string()),
        _ => None,
    }
}

/// Build an engine-local asset proxy URL.
pub fn asset_url(target_url: &str) -> String {
    asset_url_for(target_url, None, "image")
}

/// Build an engine-local asset proxy URL carrying the originating page and
/// request type so the shield can evaluate resources discovered in CSS.
pub fn asset_url_for(target_url: &str, source_url: Option<&str>, request_type: &str) -> String {
    let mut url = format!("/asset?url={}", urlencoding::encode(target_url));
    if let Some(source) = source_url {
        url.push_str("&src=");
        url.push_str(&urlencoding::encode(source));
    }
    if !request_type.is_empty() {
        url.push_str("&type=");
        url.push_str(&urlencoding::encode(request_type));
    }
    url
}

fn guess_request_type(url: &str) -> &'static str {
    let path = Url::parse(url)
        .ok()
        .map(|parsed| parsed.path().to_ascii_lowercase())
        .unwrap_or_default();
    if path.ends_with(".css") {
        "stylesheet"
    } else if path.ends_with(".woff")
        || path.ends_with(".woff2")
        || path.ends_with(".ttf")
        || path.ends_with(".otf")
        || path.ends_with(".eot")
    {
        "font"
    } else if path.ends_with(".mp4")
        || path.ends_with(".webm")
        || path.ends_with(".mp3")
        || path.ends_with(".ogg")
    {
        "media"
    } else {
        "image"
    }
}

/// Build an engine-local page proxy URL.
pub fn page_url(target_url: &str, reader: bool) -> String {
    let mut path = format!("/page?url={}", urlencoding::encode(target_url));
    if reader {
        path.push_str("&reader=1");
    }
    path
}

pub fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

pub fn decode_html_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

/// Rewrite `url(...)` and `@import "..."` references in CSS so every asset is
/// fetched through the engine proxy instead of directly from the browser.
pub fn rewrite_css_urls(css: &str, base_url: &str, source_url: Option<&str>) -> String {
    let mut out = String::with_capacity(css.len() + 64);
    let bytes = css.as_bytes();
    let mut i = 0usize;

    while i < bytes.len() {
        // @import "..." / @import '...'
        if css[i..].len() >= 7 && css[i..i + 7].eq_ignore_ascii_case("@import") {
            let start = i;
            i += 7;
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < bytes.len() && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let quote = bytes[i];
                let content_start = i + 1;
                if let Some(rel_end) = css[content_start..].find(quote as char) {
                    let end_quote = content_start + rel_end;
                    let raw = &css[content_start..end_quote];
                    if let Some(resolved) = resolve_http_url(base_url, raw) {
                        out.push_str(&css[start..i + 1]);
                        out.push_str(&asset_url_for(&resolved, source_url, "stylesheet"));
                        out.push(quote as char);
                        i = end_quote + 1;
                        continue;
                    }
                }
            }
            out.push_str(&css[start..i]);
            continue;
        }

        if i + 4 <= bytes.len() && css[i..i + 4].eq_ignore_ascii_case("url(") {
            let start = i;
            let content_start = i + 4;
            let mut j = content_start;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            let quote = if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                let q = bytes[j];
                j += 1;
                Some(q)
            } else {
                None
            };
            let value_start = j;
            let value_end = if let Some(q) = quote {
                match css[j..].find(q as char) {
                    Some(off) => j + off,
                    None => {
                        out.push_str(&css[start..content_start]);
                        i = content_start;
                        continue;
                    }
                }
            } else {
                match css[j..].find(')') {
                    Some(off) => j + off,
                    None => {
                        out.push_str(&css[start..content_start]);
                        i = content_start;
                        continue;
                    }
                }
            };
            let raw = css[value_start..value_end].trim();
            let close_end = if quote.is_some() {
                match css[value_end + 1..].find(')') {
                    Some(off) => value_end + 1 + off + 1,
                    None => value_end + 1,
                }
            } else {
                value_end + 1
            };

            if raw.is_empty()
                || raw.starts_with('#')
                || raw.to_ascii_lowercase().starts_with("data:")
            {
                out.push_str(&css[start..close_end]);
            } else if let Some(resolved) = resolve_http_url(base_url, raw) {
                out.push_str(&css[start..value_start]);
                let request_type = guess_request_type(&resolved);
                out.push_str(&asset_url_for(&resolved, source_url, request_type));
                out.push_str(&css[value_end..close_end]);
            } else {
                out.push_str(&css[start..close_end]);
            }
            i = close_end;
            continue;
        }

        // Copy one UTF-8 character at a time.
        let ch = css[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }

    out
}

/// Rewrite HTML fetched from a real website into a safe, tracker-filtered
/// document that only loads resources through the RustEdge engine.
pub fn rewrite_page_html(
    html: &str,
    base_url: &str,
    cfg: &RewriteConfig<'_>,
) -> (String, Vec<ResourceDecision>) {
    let ctx = Rc::new(RefCell::new(RewriteCtx {
        cfg,
        base_url: base_url.to_string(),
        events: Vec::new(),
    }));

    let ctx_attr = Rc::clone(&ctx);
    let ctx_script = Rc::clone(&ctx);
    let ctx_frame = Rc::clone(&ctx);
    let ctx_removed = Rc::clone(&ctx);
    let ctx_media = Rc::clone(&ctx);
    let ctx_media_av = Rc::clone(&ctx);
    let ctx_poster = Rc::clone(&ctx);
    let ctx_link = Rc::clone(&ctx);
    let ctx_anchor = Rc::clone(&ctx);
    let base_for_style_text = base_url.to_string();
    let base_for_reader = base_url.to_string();
    let base_for_attr_style = base_url.to_string();
    let source_for_attr = cfg.page_url.to_string();
    let source_for_style_text = cfg.page_url.to_string();

    let page_url_attr = escape_html(cfg.page_url);
    let nonce = cfg.nonce.to_string();
    let cosmetic_css = cfg.cosmetic_css.clone();
    let reader_mode = cfg.reader_mode;
    let injected_flag = Rc::new(Cell::new(false));

    let doc_end_flag = Rc::clone(&injected_flag);
    let doc_end_url = page_url_attr.clone();
    let doc_end_nonce = nonce.clone();
    let doc_end_css = cosmetic_css.clone();

    let mut settings = RewriteStrSettings::new()
        // Scrub inline event handlers / dangerous attributes from every element.
        .append_element_content_handler(element!("*", move |el| {
            let mut to_remove: Vec<String> = Vec::new();
            for attr in el.attributes() {
                let name = attr.name();
                if name.starts_with("on")
                    || matches!(
                        name.as_str(),
                        "srcdoc" | "ping" | "integrity" | "crossorigin" | "referrerpolicy"
                    )
                {
                    to_remove.push(name);
                }
            }
            // srcset can point at remote hosts; drop it and rely on the proxied src.
            if el.has_attribute("srcset") {
                to_remove.push("srcset".to_string());
            }
            if el.has_attribute("background") {
                to_remove.push("background".to_string());
            }
            for name in to_remove {
                el.remove_attribute(&name);
            }
            if let Some(style) = el.get_attribute("style") {
                let rewritten =
                    rewrite_css_urls(&style, &base_for_attr_style, Some(&source_for_attr));
                if rewritten != style {
                    let _ = el.set_attribute("style", &rewritten);
                }
            }
            let _ = &ctx_attr;
            Ok(())
        }))
        // Inline styles can otherwise pull remote images/fonts directly.
        .append_element_content_handler(text!("style", move |chunk| {
            let rewritten =
                rewrite_css_urls(chunk.as_str(), &base_for_style_text, Some(&source_for_style_text));
            if rewritten != chunk.as_str() {
                chunk.replace(&rewritten, ContentType::Text);
            }
            Ok(())
        }))
        .append_element_content_handler(element!("script", move |el| {
            if let Some(src) = el.get_attribute("src") {
                let resolved = resolve_http_url(&el_base(&ctx_script), &src);
                if let Some(url) = resolved {
                    let mut guard = ctx_script.borrow_mut();
                    let _ = guard.evaluate(&url, "script", false);
                }
            }
            el.remove();
            Ok(())
        }))
        .append_element_content_handler(element!(
            "iframe, frame, frameset, object, embed, applet",
            move |el| {
                if let Some(src) = el.get_attribute("src").or_else(|| el.get_attribute("data")) {
                    let resolved = resolve_http_url(&el_base(&ctx_frame), &src);
                    if let Some(url) = resolved {
                        let mut guard = ctx_frame.borrow_mut();
                        let _ = guard.evaluate(&url, "subdocument", false);
                    }
                }
                el.remove();
                Ok(())
            }
        ))
        .append_element_content_handler(element!(
            "base, meta[http-equiv], link[rel=\"prefetch\"], link[rel=\"dns-prefetch\"], link[rel=\"preconnect\"]",
            move |el| {
                let _ = &ctx_removed;
                el.remove();
                Ok(())
            }
        ))
        .append_element_content_handler(element!("form", move |el| {
            el.remove_and_keep_content();
            Ok(())
        }))
        .append_element_content_handler(element!("img[src], source[src], input[src]", move |el| {
            let Some(src) = el.get_attribute("src") else {
                return Ok(());
            };
            let lower = src.trim().to_ascii_lowercase();
            if lower.starts_with("data:image/") {
                return Ok(());
            }
            let Some(url) = resolve_http_url(&el_base(&ctx_media), &src) else {
                el.remove();
                return Ok(());
            };
            let blocked = {
                let mut guard = ctx_media.borrow_mut();
                guard.evaluate(&url, "image", false)
            };
            if blocked {
                el.remove();
            } else {
                let _ = el.set_attribute(
                    "src",
                    &asset_url_for(&url, Some(ctx_media.borrow().cfg.page_url), "image"),
                );
            }
            Ok(())
        }))
        .append_element_content_handler(element!(
            "video[src], audio[src], track[src]",
            move |el| {
                let Some(src) = el.get_attribute("src") else {
                    return Ok(());
                };
                let Some(url) = resolve_http_url(&el_base(&ctx_media_av), &src) else {
                    el.remove();
                    return Ok(());
                };
                let blocked = {
                    let mut guard = ctx_media_av.borrow_mut();
                    guard.evaluate(&url, "media", false)
                };
                if blocked {
                    el.remove();
                } else {
                    let _ = el.set_attribute(
                        "src",
                        &asset_url_for(&url, Some(ctx_media_av.borrow().cfg.page_url), "media"),
                    );
                }
                Ok(())
            }
        ))
        .append_element_content_handler(element!("video[poster]", move |el| {
            let Some(src) = el.get_attribute("poster") else {
                return Ok(());
            };
            let Some(url) = resolve_http_url(&el_base(&ctx_poster), &src) else {
                el.remove_attribute("poster");
                return Ok(());
            };
            let blocked = {
                let mut guard = ctx_poster.borrow_mut();
                guard.evaluate(&url, "image", false)
            };
            if blocked {
                el.remove_attribute("poster");
            } else {
                let _ = el.set_attribute(
                    "poster",
                    &asset_url_for(&url, Some(ctx_poster.borrow().cfg.page_url), "image"),
                );
            }
            Ok(())
        }))
        .append_element_content_handler(element!("link[href]", move |el| {
            let rel = el.get_attribute("rel").unwrap_or_default().to_ascii_lowercase();
            let request_type = if rel.split_whitespace().any(|r| r == "stylesheet") {
                "stylesheet"
            } else if rel.split_whitespace().any(|r| r == "icon" || r == "apple-touch-icon") {
                "image"
            } else {
                el.remove();
                return Ok(());
            };
            let href = el.get_attribute("href").unwrap_or_default();
            let Some(url) = resolve_http_url(&el_base(&ctx_link), &href) else {
                el.remove();
                return Ok(());
            };
            let blocked = {
                let mut guard = ctx_link.borrow_mut();
                guard.evaluate(&url, request_type, true)
            };
            if blocked {
                el.remove();
            } else {
                let _ = el.set_attribute(
                    "href",
                    &asset_url_for(&url, Some(ctx_link.borrow().cfg.page_url), request_type),
                );
            }
            Ok(())
        }))
        .append_element_content_handler(element!("a[href]", move |el| {
            let href = el.get_attribute("href").unwrap_or_default();
            let trimmed = href.trim();
            let lower = trimmed.to_ascii_lowercase();
            el.remove_attribute("target");
            el.remove_attribute("ping");
            let _ = el.set_attribute("rel", "noopener noreferrer");
            if trimmed.is_empty() || trimmed.starts_with('#') {
                return Ok(());
            }
            if lower.starts_with("javascript:") {
                el.remove_attribute("href");
                return Ok(());
            }
            if lower.starts_with("mailto:") || lower.starts_with("tel:") {
                return Ok(());
            }
            if let Some(url) = resolve_http_url(&el_base(&ctx_anchor), trimmed) {
                let _ = el.set_attribute("href", &page_url(&url, false));
            } else {
                el.remove_attribute("href");
            }
            Ok(())
        }));

    if reader_mode {
        settings = settings.append_element_content_handler(element!(
            "nav, header, footer, aside, form, button, .ad, .ads, .advertisement, .sidebar, .cookie-banner, .popup, .modal, .newsletter, .social-share",
            |el| {
                let _ = &base_for_reader;
                el.remove();
                Ok(())
            }
        ));
    }

    settings = settings.append_document_content_handler(end!(move |end| {
        if !doc_end_flag.replace(true) {
            let mut style = String::new();
            if let Some(css) = &doc_end_css {
                style.push_str("<style id=\"rustedge-cosmetic\">");
                style.push_str(css);
                style.push_str("</style>");
            }
            if reader_mode {
                style.push_str(
                    "<style id=\"rustedge-reader\">html{background:#f7f5ef!important;}body{margin:0 auto!important;max-width:760px!important;padding:28px 20px 64px!important;background:#f7f5ef!important;color:#1b1b1b!important;font:18px/1.7 Georgia,'Times New Roman',serif!important;}img,video{max-width:100%!important;height:auto!important;}a{color:#0b57d0!important;}pre,code{font-family:Consolas,monospace!important;font-size:0.9em!important;background:#ece8df!important;padding:2px 4px!important;border-radius:4px!important;}pre{overflow:auto!important;padding:12px!important;}h1,h2,h3{line-height:1.25!important;color:#111!important;}</style>",
                );
            }
            let meta = format!(
                "<meta name=\"rustedge-url\" content=\"{}\"><meta name=\"rustedge-source\" content=\"{}\">{}",
                doc_end_url, doc_end_url, style
            );
            end.append(&meta, ContentType::Html);
            let script = format!(
                "<script nonce=\"{nonce}\">(function(){{try{{var m=document.querySelector('meta[name=\"rustedge-url\"]');var u=m?m.getAttribute('content'):'';window.parent.postMessage({{source:'rustedge-engine',type:'navigate',url:u,title:document.title||''}},'*');}}catch(e){{}}}})();</script>",
                nonce = doc_end_nonce
            );
            end.append(&script, ContentType::Html);
        }
        Ok(())
    }));

    match rewrite_str(html, settings) {
        Ok(rewritten) => {
            let events = ctx.borrow().events.clone();
            (rewritten, events)
        }
        Err(_) => {
            let fallback = format!(
                "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"rustedge-url\" content=\"{}\"></head><body><pre>{}</pre><script nonce=\"{}\">window.parent.postMessage({{source:'rustedge-engine',type:'navigate',url:document.querySelector('meta[name=\"rustedge-url\"]').getAttribute('content'),title:document.title||''}},'*');</script></body></html>",
                page_url_attr,
                escape_html(html),
                nonce
            );
            (fallback, Vec::new())
        }
    }
}

// Helper kept outside the borrow-heavy closures: each closure owns the same
// Rc<RefCell<RewriteCtx>>, and this returns a clone of its base URL.
fn el_base(ctx: &Rc<RefCell<RewriteCtx<'_>>>) -> String {
    ctx.borrow().base_url.clone()
}

/// One organic search result rendered by the engine's own search page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchResult {
    pub title: String,
    pub url: String,
    pub snippet: String,
}

#[derive(Default)]
struct SearchParseState {
    results: Vec<SearchResult>,
    current_title: Option<usize>,
    current_snippet: Option<usize>,
}

fn decode_duckduckgo_href(raw: &str) -> Option<String> {
    let decoded = decode_html_entities(raw.trim());
    if decoded.is_empty() {
        return None;
    }
    let normalized = if decoded.starts_with("//") {
        format!("https:{}", decoded)
    } else {
        decoded.clone()
    };
    let parsed = Url::parse(&normalized).ok()?;
    if parsed
        .host_str()
        .map(|h| h.ends_with("duckduckgo.com"))
        .unwrap_or(false)
        && parsed.path().starts_with("/l/")
    {
        for (key, value) in parsed.query_pairs() {
            if key == "uddg" {
                let candidate = value.into_owned();
                if candidate.starts_with("http://") || candidate.starts_with("https://") {
                    return Some(candidate);
                }
            }
        }
        return None;
    }
    match parsed.scheme() {
        "http" | "https" => Some(parsed.to_string()),
        _ => None,
    }
}

/// Extract organic results from DuckDuckGo's HTML/Lite result pages.
pub fn parse_search_results(html: &str) -> Vec<SearchResult> {
    let state = Rc::new(RefCell::new(SearchParseState::default()));
    let state_link = Rc::clone(&state);
    let state_link_text = Rc::clone(&state);
    let state_snippet = Rc::clone(&state);
    let state_snippet_text = Rc::clone(&state);

    let settings = RewriteStrSettings::new()
        .append_element_content_handler(element!("a.result__a, a.result-link", move |el| {
            let Some(href) = el.get_attribute("href") else {
                return Ok(());
            };
            let Some(url) = decode_duckduckgo_href(&href) else {
                return Ok(());
            };
            let mut guard = state_link.borrow_mut();
            guard.results.push(SearchResult {
                title: String::new(),
                url,
                snippet: String::new(),
            });
            guard.current_title = Some(guard.results.len() - 1);
            guard.current_snippet = None;
            Ok(())
        }))
        .append_element_content_handler(text!("a.result__a, a.result-link", move |chunk| {
            let mut guard = state_link_text.borrow_mut();
            if let Some(idx) = guard.current_title {
                if let Some(result) = guard.results.get_mut(idx) {
                    result.title.push_str(chunk.as_str());
                }
            }
            Ok(())
        }))
        .append_element_content_handler(element!(".result__snippet, .result-snippet", move |_el| {
            let mut guard = state_snippet.borrow_mut();
            if !guard.results.is_empty() {
                guard.current_snippet = Some(guard.results.len() - 1);
            }
            Ok(())
        }))
        .append_element_content_handler(text!(".result__snippet, .result-snippet", move |chunk| {
            let mut guard = state_snippet_text.borrow_mut();
            if let Some(idx) = guard.current_snippet {
                if let Some(result) = guard.results.get_mut(idx) {
                    result.snippet.push_str(chunk.as_str());
                }
            }
            Ok(())
        }));

    let _ = rewrite_str(html, settings);

    let mut seen = HashSet::new();
    let mut cleaned = Vec::new();
    for mut result in state.borrow().results.clone() {
        result.title = decode_html_entities(result.title.trim());
        result.snippet = decode_html_entities(result.snippet.trim());
        if result.title.is_empty() || result.url.is_empty() {
            continue;
        }
        if seen.insert(result.url.clone()) {
            cleaned.push(result);
        }
        if cleaned.len() >= 15 {
            break;
        }
    }
    cleaned
}

pub fn render_search_page(
    query: &str,
    results: &[SearchResult],
    notice: Option<&str>,
    nonce: &str,
) -> String {
    let logical_url = format!("https://duckduckgo.com/?q={}", urlencoding::encode(query));
    let mut cards = String::new();
    if results.is_empty() {
        cards.push_str(
            "<p class=\"empty\">No results were returned. Try a more specific query.</p>",
        );
    }
    for result in results {
        let link = page_url(&result.url, false);
        let display_host = Url::parse(&result.url)
            .ok()
            .and_then(|u| u.host_str().map(|h| h.to_string()))
            .unwrap_or_else(|| result.url.clone());
        cards.push_str(&format!(
            "<article class=\"result\"><a class=\"title\" href=\"{}\">{}</a><p class=\"url\">{}</p><p class=\"snippet\">{}</p></article>",
            escape_html(&link),
            escape_html(&result.title),
            escape_html(&display_host),
            escape_html(&result.snippet)
        ));
    }
    let notice_html = notice
        .map(|n| format!("<p class=\"notice\">{}</p>", escape_html(n)))
        .unwrap_or_default();

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="rustedge-url" content="{logical_url_attr}">
<title>{query_attr} - RustEdge Search</title>
<style>
:root{{color-scheme:dark;}}
*{{box-sizing:border-box;}}
body{{margin:0;background:#1b1b1b;color:#e8e8e8;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;}}
.top{{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:14px;padding:16px 22px;background:#242424;border-bottom:1px solid #333;}}
.brand{{font-size:15px;font-weight:700;color:#4cc2ff;white-space:nowrap;letter-spacing:.2px;}}
form{{flex:1;display:flex;gap:8px;min-width:0;}}
input{{flex:1;min-width:0;height:38px;border-radius:999px;border:1px solid #444;background:#141414;color:#fff;padding:0 16px;font-size:14px;outline:none;}}
input:focus{{border-color:#4cc2ff;box-shadow:0 0 0 2px rgba(76,194,255,.2);}}
button{{height:38px;border-radius:999px;border:0;background:#0078d4;color:#fff;font-weight:600;padding:0 18px;cursor:pointer;}}
main{{max-width:820px;margin:0 auto;padding:24px 22px 60px;}}
.meta{{font-size:12px;color:#9a9a9a;margin:0 0 18px;}}
.result{{padding:16px 18px;margin-bottom:12px;border:1px solid #333;border-radius:12px;background:#242424;}}
.result:hover{{border-color:#4b4b4b;}}
.title{{color:#8fd3ff;font-size:18px;font-weight:600;text-decoration:none;line-height:1.35;}}
.title:hover{{text-decoration:underline;}}
.url{{margin:5px 0 0;font-size:12px;color:#7fc97f;font-family:Consolas,monospace;}}
.snippet{{margin:8px 0 0;font-size:14px;line-height:1.55;color:#cfcfcf;}}
.empty,.notice{{padding:18px;border:1px solid #3a3a3a;border-radius:12px;background:#242424;color:#c5c5c5;}}
.notice{{border-color:#8a6d1f;color:#fce100;margin-bottom:16px;}}
</style>
</head>
<body>
<header class="top">
<span class="brand">RustEdge Search</span>
<form action="/search" method="get">
<input type="search" name="q" value="{query_attr}" placeholder="Search the web without tracking" aria-label="Search query" autofocus>
<button type="submit">Search</button>
</form>
</header>
<main>
<p class="meta">Privacy-filtered results fetched by the RustEdge engine. No cookies, no JavaScript, no referrer.</p>
{notice_html}
{cards}
</main>
<script nonce="{nonce}">(function(){{try{{var m=document.querySelector('meta[name="rustedge-url"]');window.parent.postMessage({{source:'rustedge-engine',type:'navigate',url:m?m.getAttribute('content'):'',title:document.title||''}},'*');}}catch(e){{}}}})();</script>
</body>
</html>"#,
        logical_url_attr = escape_html(&logical_url),
        query_attr = escape_html(query),
        nonce = escape_html(nonce),
        notice_html = notice_html,
        cards = cards
    )
}

pub fn render_error_page(title: &str, message: &str, logical_url: &str, nonce: &str) -> String {
    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="rustedge-url" content="{url_attr}">
<title>{title_attr} - RustEdge</title>
<style>
body{{margin:0;background:#1b1b1b;color:#e8e8e8;font-family:'Segoe UI',system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;}}
.card{{max-width:620px;margin:24px;padding:28px 30px;border:1px solid #3a3a3a;border-radius:14px;background:#242424;}}
.brand{{color:#4cc2ff;font-weight:700;font-size:13px;letter-spacing:.5px;text-transform:uppercase;}}
h1{{margin:10px 0 8px;font-size:22px;}}
p{{color:#c5c5c5;line-height:1.55;margin:8px 0;word-break:break-word;}}
code{{font-family:Consolas,monospace;color:#fce100;}}
</style>
</head>
<body>
<div class="card">
<div class="brand">RustEdge Engine</div>
<h1>{title_attr}</h1>
<p>{message_html}</p>
<p><code>{url_attr}</code></p>
</div>
<script nonce="{nonce_attr}">(function(){{try{{var m=document.querySelector('meta[name="rustedge-url"]');window.parent.postMessage({{source:'rustedge-engine',type:'navigate',url:m?m.getAttribute('content'):'',title:document.title||''}},'*');}}catch(e){{}}}})();</script>
</body>
</html>"#,
        url_attr = escape_html(logical_url),
        title_attr = escape_html(title),
        message_html = escape_html(message),
        nonce_attr = escape_html(nonce)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_relative_urls_against_base() {
        assert_eq!(
            resolve_http_url("https://example.com/blog/post", "/img/a.png").as_deref(),
            Some("https://example.com/img/a.png")
        );
        assert_eq!(
            resolve_http_url("https://example.com/blog/post", "../style.css").as_deref(),
            Some("https://example.com/style.css")
        );
        assert_eq!(
            resolve_http_url("https://example.com/", "javascript:alert(1)"),
            None
        );
    }

    #[test]
    fn rewrites_css_urls_through_engine() {
        let css = "body{background:url('/bg.png');} @import \"theme.css\"; .x{background:url(data:image/png;base64,abc)}";
        let out = rewrite_css_urls(
            css,
            "https://example.com/css/main.css",
            Some("https://example.org/"),
        );
        assert!(out.contains("/asset?url=https%3A%2F%2Fexample.com%2Fbg.png"));
        assert!(out.contains("/asset?url=https%3A%2F%2Fexample.com%2Fcss%2Ftheme.css"));
        assert!(out.contains("&src=https%3A%2F%2Fexample.org%2F"));
        assert!(out.contains("data:image/png;base64,abc"));
    }

    #[test]
    fn parses_duckduckgo_results() {
        let html = r#"
            <div class="result">
              <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.rust-lang.org%2F&amp;rut=abc">Rust Programming Language</a>
              <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.rust-lang.org%2F">A language empowering everyone.</a>
            </div>
        "#;
        let results = parse_search_results(html);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].title, "Rust Programming Language");
        assert_eq!(results[0].url, "https://www.rust-lang.org/");
        assert_eq!(results[0].snippet, "A language empowering everyone.");
    }
}

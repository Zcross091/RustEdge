//! Standalone CLI probe for the privacy-shield crate.
//!
//! Usage:
//!   cargo run -p privacy-shield --example check_url
//!
//! It loads a small set of default filters, probes several URLs, prints the
//! blocking decision + matched filter for each, then demonstrates per-site and
//! global toggles and cosmetic CSS generation.

use privacy_shield::{extract_domain, normalize_url_input, PrivacyShield};

fn main() {
    let rules = vec![
        // EasyList-style network rules
        "||doubleclick.net^".to_string(),
        "||analytics.example.com^".to_string(),
        "||evil-tracker.com^|https://third-party".to_string(),
        // Cosmetic rules
        "example.org##.ad-banner".to_string(),
        "news.site.org##[data-sponsor]".to_string(),
    ];

    let db_path = std::env::temp_dir().join("check_url_probe.redb");
    let _ = std::fs::remove_file(&db_path);

    let (shield, _rx) =
        PrivacyShield::new(&db_path, &rules).expect("Failed to initialize PrivacyShield");

    println!("== PrivacyShield probe (default filters loaded) ==");
    println!("Global enabled: true | Site-level blocks: none\n");

    let probes = vec![
        (
            "https://stats.doubleclick.net/pixel.js",
            "https://example.org/article",
            "script",
        ),
        (
            "https://analytics.example.com/collect?v=1",
            "https://example.org/article",
            "xmlhttprequest",
        ),
        (
            "https://evil-tracker.com/log.gif",
            "https://example.org/article",
            "image",
        ),
        (
            "https://example.org/styles.css",
            "https://example.org/article",
            "stylesheet",
        ),
        (
            "https://good-cdn.com/app.js",
            "https://example.org/article",
            "script",
        ),
        (
            "https://news.site.org/home",
            "https://news.site.org/home",
            "subdocument",
        ),
    ];

    for (url, source, rtype) in &probes {
        let blocked = shield.should_block_request(1, url, source, rtype);
        let source_domain = extract_domain(source);
        let cosmetic = shield
            .cosmetic_css_for(url)
            .unwrap_or_else(|| "-".to_string());
        println!(
            "  [{}] {} <- {} ({})",
            if blocked { "BLOCK" } else { "allow" },
            url,
            source_domain,
            rtype
        );
        if cosmetic != "-" {
            println!("         cosmetic CSS: {}", cosmetic);
        }
    }

    println!("\n== Per-site toggle: disable shield for example.org ==");
    shield.set_site_enabled("example.org", false).unwrap();
    println!(
        "  example.org shield active: {}",
        shield.is_active_for("example.org")
    );

    let still_blocked = shield.should_block_request(
        1,
        "https://stats.doubleclick.net/pixel.js",
        "https://example.org/article",
        "script",
    );
    println!(
        "  doubleclick pixel on example.org after disable: {} (expect allow)",
        if still_blocked { "BLOCK" } else { "allow" }
    );

    println!("\n== Global toggle: disable shield entirely ==");
    shield.set_global_enabled(false).unwrap();
    println!(
        "  global active: {} | example.org active: {}",
        shield.is_active_for("example.org"),
        shield.is_active_for("evil-tracker.com")
    );

    println!("\n== URL normalization ==");
    for input in ["example.com", "https://already.com/x", ""] {
        println!("  {:?} -> {}", input, normalize_url_input(input));
    }

    let _ = std::fs::remove_file(&db_path);
    println!("\n== Probe complete ==");
}

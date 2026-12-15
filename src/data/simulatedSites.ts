import { CosmeticAdSlot, ResourceManifestItem, Workspace } from '../types/browser';
import { extractDomain } from '../engine/adblockEngine';

export interface SimulatedPageContent {
  url: string;
  domain: string;
  title: string;
  category: 'Editorial' | 'Documentation' | 'Commerce' | 'Feed' | 'Benchmarks' | 'Portal' | 'Custom';
  authorOrSource: string;
  publishedLabel: string;
  readTime: string;
  heroImage?: string;
  heroAlt?: string;
  lead: string;
  sections: {
    heading: string;
    paragraphs: string[];
    codeSnippet?: string;
  }[];
  resources: ResourceManifestItem[];
  adSlots: CosmeticAdSlot[];
  relatedLinks: { title: string; url: string }[];
  tableData?: {
    headers: string[];
    rows: string[][];
  };
  productSpec?: {
    price: string;
    variants: { id: string; label: string; stock: string }[];
    specs: { label: string; value: string }[];
  };
  feedPosts?: {
    id: string;
    author: string;
    handle: string;
    time: string;
    body: string;
    likes: number;
  }[];
}

export const SIMULATED_SITE_CATALOG: SimulatedPageContent[] = [
  {
    url: 'https://news.rustwire.dev/servo-webrender-2026',
    domain: 'news.rustwire.dev',
    title: 'Inside Servo’s Parallel Layout & Native Network Shielding',
    category: 'Editorial',
    authorOrSource: 'RustWire Systems Desk',
    publishedLabel: 'December 2026',
    readTime: '5 min read',
    heroImage: '/src/assets/images/editorial_gpu_architecture_1797364776871.jpg',
    heroAlt: 'Precision matte dark aluminum workstation with optical prism refracting copper light',
    lead: 'How embedding libservo directly in Rust unlocks sub-millisecond tracker interception and GPU-composited split viewports without Chromium’s multi-process RAM tax.',
    sections: [
      {
        heading: 'Pre-Fetch Interception Before DNS Resolution',
        paragraphs: [
          'Traditional browser extensions rely on JavaScript runtimes or declarative manifest ceilings that inspect requests only after significant browser plumbing has already allocated buffers. By linking adblock-rust directly into Servo’s components/net resource manager, RustEdge evaluates every script, image, and XHR request on the resource thread before a single TCP socket or DNS packet leaves the machine.',
          'Shared state between the egui chrome and Servo’s network thread lives inside an Arc<RwLock<ShieldState>>, keeping hot-path reads lock-free for concurrent page loads while persisting domain overrides atomically to redb.',
        ],
      },
      {
        heading: 'Stylo Cosmetic Injection Before First Paint',
        paragraphs: [
          'Blocking network scripts prevents trackers from executing, yet ad-heavy publishers still reserve awkward rectangular placeholders in their markup. Querying url_cosmetic_resources(page_url) feeds matching CSS selectors straight into Servo’s Stylo engine as a user stylesheet.',
          'Try toggling the Privacy Shield off for news.rustwire.dev in the Omnibox above: the leaderboard banner and sponsored native card immediately reappear, and the five intercepted ad/analytics calls pass through.',
        ],
      },
    ],
    resources: [
      { url: 'https://news.rustwire.dev/assets/article.css', type: 'stylesheet', label: 'Primary Stylesheet', sizeKb: 24 },
      { url: 'https://news.rustwire.dev/assets/hero.jpg', type: 'image', label: 'Article Lead Photo', sizeKb: 186 },
      { url: 'https://stats.doubleclick.net/pixel.js', type: 'script', label: 'DoubleClick Ad Script', sizeKb: 68 },
      { url: 'https://www.google-analytics.com/g/collect?v=2', type: 'xmlhttprequest', label: 'GA4 Telemetry Beacon', sizeKb: 4 },
      { url: 'https://cdn.taboola.com/libtrc/rustwire/loader.js', type: 'script', label: 'Taboola Recommendation Widget', sizeKb: 142 },
      { url: 'https://api.segment.io/v1/t', type: 'xmlhttprequest', label: 'Segment Event Collector', sizeKb: 6 },
      { url: 'https://static.hotjar.com/c/hotjar-9182.js', type: 'script', label: 'Hotjar Session Replay', sizeKb: 94 },
    ],
    adSlots: [
      {
        id: 'rw-top-banner',
        selector: '.ad-banner',
        label: 'Leaderboard Ad (.ad-banner)',
        headline: 'Enterprise Cloud Retargeting Suite — Scale Impressions 4x',
        sponsor: 'Served via doubleclick.net',
        placement: 'banner',
      },
      {
        id: 'rw-sponsored',
        selector: '.sponsored-card',
        label: 'Native Sponsored Card (.sponsored-card)',
        headline: 'Sponsored Content: 12 Analytics SDKs Every Publisher Should Bundle',
        sponsor: 'Promoted by Taboola Network',
        placement: 'inline',
      },
    ],
    relatedLinks: [
      { title: 'Servo Architecture Reference', url: 'https://docs.servo.org/architecture' },
      { title: 'WebRender Frame Pacing Benchmarks', url: 'https://benchmarks.webrender.io/frame-pacing' },
      { title: 'CopperCraft Hardware Studio', url: 'https://shop.coppercraft.io/monolith-75' },
    ],
  },
  {
    url: 'https://docs.servo.org/architecture',
    domain: 'docs.servo.org',
    title: 'Servo Constellation, Stylo & WebRender Embedding Guide',
    category: 'Documentation',
    authorOrSource: 'Servo Engine Documentation',
    publishedLabel: 'Updated Q4 2026',
    readTime: '6 min read',
    lead: 'Reference documentation for embedding libservo into a custom winit + egui desktop shell with isolated CookieJars and dual WebViewId compositing.',
    sections: [
      {
        heading: 'Constellation & Pipeline Isolation',
        paragraphs: [
          'Servo replaces OS-heavy per-tab Chromium processes with a Rust-managed Constellation coordinating script threads (SpiderMonkey), parallel Stylo CSS workers, and Layout 2020 pipelines over typed ipc-channel queues.',
          'Each workspace in RustEdge binds a dedicated storage and CookieJar context inside Servo’s net subsystem, allowing instant context switching between Work, Dev, and Personal sessions with zero cross-workspace cookie leakage.',
        ],
        codeSnippet: `// Hook inside components/net/http_loader.rs
if shield.should_block_request(tab_id, &request_url, &origin_url, resource_type) {
    return Err(NetworkError::Internal("Blocked by Privacy Shield".into()));
}`,
      },
      {
        heading: 'Dual WebViewId Split-Screen Rectangles',
        paragraphs: [
          'WebRender composites active pipelines onto shared GPU framebuffers managed by surfman. Rendering native split-screen requires assigning two viewport Rects inside the same winit window surface—eliminating duplicated browser chrome and preserving locked 60+ FPS divider resizing.',
        ],
      },
    ],
    resources: [
      { url: 'https://docs.servo.org/styles/docs.css', type: 'stylesheet', label: 'Documentation Styles', sizeKb: 18 },
      { url: 'https://docs.servo.org/search-index.json', type: 'xmlhttprequest', label: 'Local Docs Index', sizeKb: 52 },
      { url: 'https://telemetry.admetrics.co/docs-ping.js', type: 'script', label: 'Third-Party Docs Tracker', sizeKb: 19 },
    ],
    adSlots: [],
    relatedLinks: [
      { title: 'RustWire: Inside Servo Shielding', url: 'https://news.rustwire.dev/servo-webrender-2026' },
      { title: 'WebRender Frame Benchmarks', url: 'https://benchmarks.webrender.io/frame-pacing' },
      { title: 'DevStream Community Feed', url: 'https://social.devstream.net/feed' },
    ],
  },
  {
    url: 'https://shop.coppercraft.io/monolith-75',
    domain: 'shop.coppercraft.io',
    title: 'Monolith 75 — Machined Graphite & Copper Keyboard',
    category: 'Commerce',
    authorOrSource: 'CopperCraft Industrial',
    publishedLabel: 'In Stock · Batch 04',
    readTime: 'Product Spec',
    heroImage: '/src/assets/images/product_mechanical_keyboard_1797364778215.jpg',
    heroAlt: 'Machined dark graphite and brushed copper mechanical keyboard on dark basalt surface',
    lead: 'CNC-milled 6063 aluminum chassis paired with a hand-brushed solid C110 copper switch plate and QMK/VIA open firmware.',
    sections: [
      {
        heading: 'Acoustic Architecture & Build',
        paragraphs: [
          'Engineered with an isolated silicone gasket mount and a 1.5mm solid copper internal weight that dampens hollow chassis resonance. Ships pre-flashed with zero-telemetry open-source firmware.',
        ],
      },
    ],
    productSpec: {
      price: '$340.00',
      variants: [
        { id: 'graphite-copper', label: 'Graphite + Brushed Copper', stock: '14 units ready' },
        { id: 'obsidian-raw', label: 'Matte Obsidian + Raw Brass', stock: '6 units ready' },
      ],
      specs: [
        { label: 'Layout', value: '75% Exploded ISO / ANSI' },
        { label: 'Chassis Weight', value: '2.18 kg assembled' },
        { label: 'Firmware', value: 'QMK / Open Rust Configurator' },
        { label: 'Polling Rate', value: '1000 Hz USB-C' },
      ],
    },
    resources: [
      { url: 'https://shop.coppercraft.io/assets/store.css', type: 'stylesheet', label: 'Storefront Styles', sizeKb: 31 },
      { url: 'https://shop.coppercraft.io/assets/monolith75.jpg', type: 'image', label: 'Product Studio Image', sizeKb: 210 },
      { url: 'https://ads.coppercraft.io/retarget/banner.js', type: 'script', label: 'Retargeting Ad Tag', sizeKb: 54 },
      { url: 'https://ib.adnxs.com/ut/v3/prebid', type: 'xmlhttprequest', label: 'AppNexus Prebid Auction', sizeKb: 28 },
      { url: 'https://fingerprint.trackers.io/fp.min.js', type: 'script', label: 'Canvas Fingerprint Collector', sizeKb: 41 },
      { url: 'https://cm.g.doubleclick.net/pixel', type: 'image', label: 'Cookie Sync Pixel', sizeKb: 1 },
    ],
    adSlots: [
      {
        id: 'cc-promo',
        selector: '.promo-banner',
        label: 'Cross-Site Promo Banner (.promo-banner)',
        headline: 'Flash Retargeting Offer: Financing & Extended Warranty Partner',
        sponsor: 'Injected by ads.coppercraft.io',
        placement: 'banner',
      },
      {
        id: 'cc-pixel',
        selector: '.tracker-pixel-banner',
        label: 'Affiliate Tracker Strip (.tracker-pixel-banner)',
        headline: 'Partner Analytics Notice — Tracking Cookie Sync Active',
        sponsor: 'fingerprint.trackers.io',
        placement: 'inline',
      },
    ],
    relatedLinks: [
      { title: 'RustWire Systems News', url: 'https://news.rustwire.dev/servo-webrender-2026' },
      { title: 'DevStream Feed', url: 'https://social.devstream.net/feed' },
    ],
  },
  {
    url: 'https://social.devstream.net/feed',
    domain: 'social.devstream.net',
    title: 'DevStream — Rust & Browser Engines Feed',
    category: 'Feed',
    authorOrSource: 'DevStream Community',
    publishedLabel: 'Live Stream',
    readTime: 'Community Feed',
    lead: 'Engineering dispatches from systems developers building on Servo, WebRender, redb, and egui.',
    sections: [
      {
        heading: 'Recent Engineering Updates',
        paragraphs: [
          'Community discussion on incremental mozjs builds with sccache, adblock-rust filter compilation times, and pure-Rust desktop browser shells.',
        ],
      },
    ],
    feedPosts: [
      {
        id: 'p1',
        author: 'Maren Lindqvist',
        handle: '@mlindqvist',
        time: '14m ago',
        body: 'Wired adblock-rust 0.9 into our custom Servo resource loader today. EasyList + EasyPrivacy compiled in 118ms and pre-fetch checks average under 40 microseconds per URL.',
        likes: 84,
      },
      {
        id: 'p2',
        author: 'Kenji Takahashi',
        handle: '@ktakahashi',
        time: '1h ago',
        body: 'Switching from SQLite FFI bindings to redb 2.1 removed our last C++ dependency in the browser-ui persistence crate. Zero-copy read transactions feel instantaneous on startup.',
        likes: 129,
      },
      {
        id: 'p3',
        author: 'Devon Mercer',
        handle: '@dmercer_sys',
        time: '3h ago',
        body: 'Pro tip for anyone hacking on servoshell: set RUSTC_WRAPPER=sccache before your first build so mozjs never recompiles when you iterate on egui sidebar layouts.',
        likes: 217,
      },
    ],
    resources: [
      { url: 'https://social.devstream.net/app.css', type: 'stylesheet', label: 'Feed Stylesheet', sizeKb: 22 },
      { url: 'https://pixel.devstream.net/impression.gif', type: 'image', label: 'Impression Beacon Pixel', sizeKb: 2 },
      { url: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', type: 'script', label: 'AdSense Script', sizeKb: 112 },
      { url: 'https://social.devstream.net/ad-delivery/promoted.js', type: 'script', label: 'Promoted Feed Injector', sizeKb: 38 },
      { url: 'https://metrics.devstream.net/collect?v=1', type: 'xmlhttprequest', label: 'Scroll Depth XHR Tracker', sizeKb: 5 },
    ],
    adSlots: [
      {
        id: 'ds-promoted',
        selector: '.promoted-post',
        label: 'Promoted Feed Card (.promoted-post)',
        headline: 'Promoted: Deploy Full-Stack Ad Attribution Pipelines in 5 Minutes',
        sponsor: 'Sponsored · googlesyndication.com',
        placement: 'inline',
      },
    ],
    relatedLinks: [
      { title: 'Servo Embedding Docs', url: 'https://docs.servo.org/architecture' },
      { title: 'RustWire Feature Story', url: 'https://news.rustwire.dev/servo-webrender-2026' },
    ],
  },
  {
    url: 'https://benchmarks.webrender.io/frame-pacing',
    domain: 'benchmarks.webrender.io',
    title: 'WebRender + egui vs. Chromium Shell — Resource Benchmarks',
    category: 'Benchmarks',
    authorOrSource: 'WebRender Performance Lab',
    publishedLabel: 'Benchmark Suite v4',
    readTime: '3 min read',
    lead: 'Comparative measurements of baseline memory footprint, cold startup latency, and ad-interception overhead across 12 open tabs.',
    sections: [
      {
        heading: 'Key Findings',
        paragraphs: [
          'Running tabs as lightweight Servo constellation pipelines inside a single GPU-accelerated egui host reduces idle RAM usage dramatically compared to spawning separate OS processes per origin, while native Rust network hooks eliminate extension IPC hops.',
        ],
      },
    ],
    tableData: {
      headers: ['Metric (12 Open Tabs)', 'RustEdge (Servo + egui)', 'Chromium + JS Extension', 'Delta'],
      rows: [
        ['Baseline Resident Memory', '312 MB', '1,180 MB', '-73.6%'],
        ['Pre-Fetch Ad Check Latency', '0.04 ms', '1.85 ms', '46x faster'],
        ['Cold Window Launch', '240 ms', '680 ms', '-64.7%'],
        ['Sidebar Collapse Frame Time', '4.1 ms (144 Hz)', '11.4 ms (60 Hz)', 'Locked 60+ FPS'],
        ['Isolated Workspace Switch', '1.2 ms', '190 ms', 'Instant'],
      ],
    },
    resources: [
      { url: 'https://benchmarks.webrender.io/table.css', type: 'stylesheet', label: 'Benchmark Styles', sizeKb: 14 },
      { url: 'https://api.segment.io/v1/page', type: 'xmlhttprequest', label: 'Segment Pageview Ping', sizeKb: 4 },
      { url: 'https://www.google-analytics.com/analytics.js', type: 'script', label: 'Legacy Analytics Script', sizeKb: 46 },
    ],
    adSlots: [
      {
        id: 'bench-pixel',
        selector: '.tracker-pixel-banner',
        label: 'Telemetry Consent Banner (.tracker-pixel-banner)',
        headline: 'Third-Party Benchmark Telemetry Opt-In Strip',
        sponsor: 'segment.io + google-analytics.com',
        placement: 'banner',
      },
    ],
    relatedLinks: [
      { title: 'Servo Architecture Guide', url: 'https://docs.servo.org/architecture' },
      { title: 'RustWire Analysis', url: 'https://news.rustwire.dev/servo-webrender-2026' },
    ],
  },
  {
    url: 'https://search.rustedge.local/',
    domain: 'search.rustedge.local',
    title: 'RustEdge Start — Local New Tab',
    category: 'Portal',
    authorOrSource: 'RustEdge Local',
    publishedLabel: 'Offline First',
    readTime: 'Zero Trackers',
    lead: 'Pure-Rust Servo start surface with zero external telemetry. Choose a test destination below or enter any URL in the Omnibox to inspect live network shielding.',
    sections: [],
    resources: [
      { url: 'https://search.rustedge.local/start.css', type: 'stylesheet', label: 'Internal Start Styles', sizeKb: 8 },
    ],
    adSlots: [],
    relatedLinks: [
      { title: 'RustWire News (5 Trackers + 2 Cosmetic Ads)', url: 'https://news.rustwire.dev/servo-webrender-2026' },
      { title: 'CopperCraft Store (4 Trackers + 2 Ad Slots)', url: 'https://shop.coppercraft.io/monolith-75' },
      { title: 'DevStream Feed (4 Trackers + Promoted Card)', url: 'https://social.devstream.net/feed' },
      { title: 'Servo Docs (1 Tracker + Clean Code)', url: 'https://docs.servo.org/architecture' },
      { title: 'WebRender Benchmarks (2 Trackers + Data Table)', url: 'https://benchmarks.webrender.io/frame-pacing' },
    ],
  },
];

export function resolveSimulatedPage(rawUrl: string): SimulatedPageContent {
  const clean = rawUrl.trim();
  const exact = SIMULATED_SITE_CATALOG.find(
    (p) => p.url.toLowerCase() === clean.toLowerCase()
  );
  if (exact) return exact;

  const domain = extractDomain(clean);
  const byDomain = SIMULATED_SITE_CATALOG.find((p) => p.domain === domain);
  if (byDomain && domain !== 'search.rustedge.local') {
    return { ...byDomain, url: clean };
  }

  // Handle local search queries
  if (domain === 'search.rustedge.local' && clean.includes('?q=')) {
    const query = decodeURIComponent(clean.split('?q=')[1] || '').trim();
    const matches = SIMULATED_SITE_CATALOG.filter(
      (p) =>
        p.domain !== 'search.rustedge.local' &&
        (p.title.toLowerCase().includes(query.toLowerCase()) ||
          p.lead.toLowerCase().includes(query.toLowerCase()) ||
          p.domain.toLowerCase().includes(query.toLowerCase()))
    );
    return {
      url: clean,
      domain: 'search.rustedge.local',
      title: `Search: ${query}`,
      category: 'Portal',
      authorOrSource: 'Local Workspace Index',
      publishedLabel: `${matches.length} matches`,
      readTime: 'Instant lookup',
      lead:
        matches.length > 0
          ? `Showing ${matches.length} destinations matching "${query}" across your local Servo test catalog.`
          : `No pre-built destination matched "${query}". You can also enter any domain directly (e.g., example.org) to inspect simulated pre-fetch shielding.`,
      sections: [],
      resources: [
        { url: 'https://search.rustedge.local/query.css', type: 'stylesheet', label: 'Search Stylesheet', sizeKb: 6 },
      ],
      adSlots: [],
      relatedLinks: (matches.length > 0 ? matches : SIMULATED_SITE_CATALOG.slice(0, 4)).map((m) => ({
        title: m.title,
        url: m.url,
      })),
    };
  }

  // Dynamic custom domain generator so any URL the user enters works realistically
  return {
    url: clean,
    domain,
    title: `${domain} — Simulated Servo Document`,
    category: 'Custom',
    authorOrSource: domain,
    publishedLabel: 'Live Sandbox Probe',
    readTime: 'Dynamic page',
    lead: `Simulated web document rendered for ${clean}. Sub-resource probes below run through your active Privacy Shield rules in real time.`,
    sections: [
      {
        heading: 'Pre-Fetch Interception Sandbox',
        paragraphs: [
          `Every time you navigate to a custom address like ${domain}, RustEdge dispatches realistic third-party script, image, and XHR probes through the same adblock-rust matching engine used across the browser.`,
          `Add custom rules targeting "${domain}" in the Shield Lab (for example: ${domain}##.tracker-pixel-banner or ||analytics.example.com^) and watch them apply here immediately.`,
        ],
      },
    ],
    resources: [
      { url: `https://${domain}/main.css`, type: 'stylesheet', label: 'Primary Stylesheet', sizeKb: 16 },
      { url: 'https://stats.doubleclick.net/pixel.js', type: 'script', label: 'DoubleClick Script Probe', sizeKb: 64 },
      { url: 'https://www.google-analytics.com/g/collect?v=2', type: 'xmlhttprequest', label: 'Analytics Beacon Probe', sizeKb: 3 },
      { url: 'https://api.segment.io/v1/t', type: 'xmlhttprequest', label: 'Segment Event Probe', sizeKb: 5 },
    ],
    adSlots: [
      {
        id: `custom-banner-${domain}`,
        selector: '.tracker-pixel-banner',
        label: 'Generic Ad Strip (.tracker-pixel-banner)',
        headline: `Third-Party Promotional Banner on ${domain}`,
        sponsor: 'Matched by ##.tracker-pixel-banner',
        placement: 'banner',
      },
    ],
    relatedLinks: [
      { title: 'Open RustWire News', url: 'https://news.rustwire.dev/servo-webrender-2026' },
      { title: 'Open Servo Architecture Docs', url: 'https://docs.servo.org/architecture' },
    ],
  };
}

export const INITIAL_WORKSPACES: Workspace[] = [
  {
    id: 'ws-dev',
    name: 'Dev',
    accent: '#D95D39',
    activeTabId: 101,
    splitTabId: null,
    splitRatio: 0.5,
    tabs: [
      {
        id: 101,
        title: 'Inside Servo’s Parallel Layout & Native Network Shielding',
        url: 'https://news.rustwire.dev/servo-webrender-2026',
        history: ['https://news.rustwire.dev/servo-webrender-2026'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 102,
        title: 'Servo Constellation, Stylo & WebRender Embedding Guide',
        url: 'https://docs.servo.org/architecture',
        history: ['https://docs.servo.org/architecture'],
        historyIndex: 0,
        parentId: 101,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 103,
        title: 'WebRender + egui vs. Chromium Shell — Resource Benchmarks',
        url: 'https://benchmarks.webrender.io/frame-pacing',
        history: ['https://benchmarks.webrender.io/frame-pacing'],
        historyIndex: 0,
        parentId: 101,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 104,
        title: 'DevStream — Rust & Browser Engines Feed',
        url: 'https://social.devstream.net/feed',
        history: ['https://social.devstream.net/feed'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [
      { name: 'servo_docs_theme', domain: 'docs.servo.org', value: 'dark_graphite', sameSite: 'Strict', httpOnly: false },
      { name: 'devstream_session', domain: 'social.devstream.net', value: 'ds_dev_9f81c2', sameSite: 'Lax', httpOnly: true },
    ],
  },
  {
    id: 'ws-work',
    name: 'Work',
    accent: '#3B82F6',
    activeTabId: 201,
    splitTabId: 202,
    splitRatio: 0.52,
    tabs: [
      {
        id: 201,
        title: 'WebRender + egui vs. Chromium Shell — Resource Benchmarks',
        url: 'https://benchmarks.webrender.io/frame-pacing',
        history: ['https://benchmarks.webrender.io/frame-pacing'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 202,
        title: 'Servo Constellation, Stylo & WebRender Embedding Guide',
        url: 'https://docs.servo.org/architecture',
        history: ['https://docs.servo.org/architecture'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [
      { name: 'bench_suite_pref', domain: 'benchmarks.webrender.io', value: 'p99_frame_time', sameSite: 'Strict', httpOnly: false },
      { name: 'corp_sso_token', domain: 'docs.servo.org', value: 'work_iso_440a', sameSite: 'Strict', httpOnly: true },
    ],
  },
  {
    id: 'ws-personal',
    name: 'Personal',
    accent: '#16A34A',
    activeTabId: 301,
    splitTabId: null,
    splitRatio: 0.5,
    tabs: [
      {
        id: 301,
        title: 'Monolith 75 — Machined Graphite & Copper Keyboard',
        url: 'https://shop.coppercraft.io/monolith-75',
        history: ['https://shop.coppercraft.io/monolith-75'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 302,
        title: 'RustEdge Start — Local New Tab',
        url: 'https://search.rustedge.local/',
        history: ['https://search.rustedge.local/'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [
      { name: 'cc_cart_id', domain: 'shop.coppercraft.io', value: 'cart_personal_7b1', sameSite: 'Lax', httpOnly: true },
    ],
  },
];

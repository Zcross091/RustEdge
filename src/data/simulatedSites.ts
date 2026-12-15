import { CosmeticAdSlot, ResourceManifestItem, Workspace } from '../types/browser';
import { extractDomain } from '../engine/adblockEngine';

export interface SimulatedPageContent {
  url: string;
  domain: string;
  title: string;
  subtitle: string;
  heroImage?: string;
  heroAlt?: string;
  paragraphs: string[];
  codeSnippet?: string;
  tableData?: {
    headers: string[];
    rows: string[][];
  };
  resources: ResourceManifestItem[];
  adSlots: CosmeticAdSlot[];
}

export const SIMULATED_SITE_CATALOG: SimulatedPageContent[] = [
  {
    url: 'https://news.rustwire.dev/servo-webrender-2026',
    domain: 'news.rustwire.dev',
    title: 'Inside Servo’s Parallel Layout & Native Network Shielding',
    subtitle: 'RustWire · December 2026 · 5 min read',
    heroImage: '/src/assets/images/editorial_gpu_architecture_1797364776871.jpg',
    heroAlt: 'Dark aluminum workstation with optical prism refracting copper light',
    paragraphs: [
      'Linking adblock-rust directly into Servo’s resource manager evaluates every script, image, and XHR request on the network thread before a single DNS lookup or TLS handshake occurs.',
      'Querying url_cosmetic_resources feeds matching CSS selectors straight into Servo’s Stylo engine as a user stylesheet, collapsing ad containers before first paint. Click Play Demo or toggle the Shield in the Omnibox to watch the blocked trackers and hidden ad slots toggle live.',
    ],
    resources: [
      { url: 'https://news.rustwire.dev/article.css', type: 'stylesheet', label: 'Stylesheet', sizeKb: 24 },
      { url: 'https://stats.doubleclick.net/pixel.js', type: 'script', label: 'DoubleClick', sizeKb: 68 },
      { url: 'https://www.google-analytics.com/g/collect?v=2', type: 'xmlhttprequest', label: 'GA4 Beacon', sizeKb: 4 },
      { url: 'https://cdn.taboola.com/libtrc/loader.js', type: 'script', label: 'Taboola', sizeKb: 142 },
      { url: 'https://api.segment.io/v1/t', type: 'xmlhttprequest', label: 'Segment', sizeKb: 6 },
      { url: 'https://static.hotjar.com/c/hotjar-9182.js', type: 'script', label: 'Hotjar', sizeKb: 94 },
    ],
    adSlots: [
      {
        id: 'rw-top-banner',
        selector: '.ad-banner',
        label: '.ad-banner',
        headline: 'Enterprise Retargeting Suite — Scale Ad Impressions 4x',
        sponsor: 'doubleclick.net',
        placement: 'banner',
      },
      {
        id: 'rw-sponsored',
        selector: '.sponsored-card',
        label: '.sponsored-card',
        headline: 'Sponsored: 12 Analytics SDKs Every Publisher Bundles',
        sponsor: 'taboola.com',
        placement: 'inline',
      },
    ],
  },
  {
    url: 'https://docs.servo.org/architecture',
    domain: 'docs.servo.org',
    title: 'Servo Constellation, Stylo & WebRender Embedding',
    subtitle: 'Servo Documentation · libservo',
    paragraphs: [
      'Servo coordinates script threads, parallel Stylo CSS workers, and Layout 2020 pipelines through typed ipc-channel queues rather than heavy per-tab OS processes.',
      'WebRender composites multiple active WebViewId rectangles into one GPU window surface, keeping split-screen resizing and workspace switches instantaneous.',
    ],
    codeSnippet: `if shield.should_block_request(tab_id, &request_url, &origin_url, resource_type) {
    return Err(NetworkError::Internal("Blocked by Privacy Shield".into()));
}`,
    resources: [
      { url: 'https://docs.servo.org/docs.css', type: 'stylesheet', label: 'Docs Styles', sizeKb: 18 },
      { url: 'https://telemetry.admetrics.co/docs-ping.js', type: 'script', label: 'Third-Party Tracker', sizeKb: 19 },
    ],
    adSlots: [],
  },
  {
    url: 'https://shop.coppercraft.io/monolith-75',
    domain: 'shop.coppercraft.io',
    title: 'Monolith 75 — Machined Graphite & Copper Keyboard',
    subtitle: 'CopperCraft · $340.00 · In Stock',
    heroImage: '/src/assets/images/product_mechanical_keyboard_1797364778215.jpg',
    heroAlt: 'Machined dark graphite and brushed copper mechanical keyboard',
    paragraphs: [
      'CNC-milled 6063 aluminum chassis paired with a hand-brushed solid copper switch plate, silicone gasket mount, and open QMK firmware.',
    ],
    resources: [
      { url: 'https://shop.coppercraft.io/store.css', type: 'stylesheet', label: 'Storefront CSS', sizeKb: 31 },
      { url: 'https://ads.coppercraft.io/retarget/banner.js', type: 'script', label: 'Retargeting Tag', sizeKb: 54 },
      { url: 'https://ib.adnxs.com/ut/v3/prebid', type: 'xmlhttprequest', label: 'AppNexus Prebid', sizeKb: 28 },
      { url: 'https://fingerprint.trackers.io/fp.min.js', type: 'script', label: 'Fingerprinter', sizeKb: 41 },
      { url: 'https://cm.g.doubleclick.net/pixel', type: 'image', label: 'Cookie Sync', sizeKb: 1 },
    ],
    adSlots: [
      {
        id: 'cc-promo',
        selector: '.promo-banner',
        label: '.promo-banner',
        headline: 'Flash Retargeting Offer — Extended Financing Partner',
        sponsor: 'ads.coppercraft.io',
        placement: 'banner',
      },
    ],
  },
  {
    url: 'https://benchmarks.webrender.io/frame-pacing',
    domain: 'benchmarks.webrender.io',
    title: 'Servo + egui vs. Chromium Shell Benchmarks',
    subtitle: 'WebRender Lab · 12 Open Tabs',
    paragraphs: [
      'Lightweight constellation pipelines and native Rust network interception avoid Chromium’s per-origin process overhead and JS extension IPC latency.',
    ],
    tableData: {
      headers: ['Metric', 'ServoShield (Target)', 'Chromium + Ext', 'Delta'],
      rows: [
        ['Resident Memory', '312 MB', '1,180 MB', '-73.6%'],
        ['Ad Check Latency', '0.04 ms', '1.85 ms', '46x faster'],
        ['Cold Launch', '240 ms', '680 ms', '-64.7%'],
        ['Workspace Switch', '1.2 ms', '190 ms', 'Instant'],
      ],
    },
    resources: [
      { url: 'https://benchmarks.webrender.io/table.css', type: 'stylesheet', label: 'Table CSS', sizeKb: 14 },
      { url: 'https://api.segment.io/v1/page', type: 'xmlhttprequest', label: 'Segment Ping', sizeKb: 4 },
      { url: 'https://www.google-analytics.com/analytics.js', type: 'script', label: 'Analytics JS', sizeKb: 46 },
    ],
    adSlots: [
      {
        id: 'bench-pixel',
        selector: '.tracker-pixel-banner',
        label: '.tracker-pixel-banner',
        headline: 'Third-Party Telemetry Opt-In Strip',
        sponsor: 'segment.io',
        placement: 'banner',
      },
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
  if (byDomain) return { ...byDomain, url: clean };

  return {
    url: clean,
    domain,
    title: domain,
    subtitle: 'Simulated Servo Document',
    paragraphs: [
      `Live pre-fetch sandbox for ${clean}. Third-party script and analytics probes run through your active Privacy Shield rules automatically.`,
    ],
    resources: [
      { url: `https://${domain}/main.css`, type: 'stylesheet', label: 'Stylesheet', sizeKb: 16 },
      { url: 'https://stats.doubleclick.net/pixel.js', type: 'script', label: 'DoubleClick Probe', sizeKb: 64 },
      { url: 'https://www.google-analytics.com/g/collect?v=2', type: 'xmlhttprequest', label: 'GA4 Probe', sizeKb: 3 },
    ],
    adSlots: [
      {
        id: `custom-${domain}`,
        selector: '.tracker-pixel-banner',
        label: '.tracker-pixel-banner',
        headline: `Third-Party Ad Banner on ${domain}`,
        sponsor: 'Matched by ##.tracker-pixel-banner',
        placement: 'banner',
      },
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
        title: 'Servo Constellation, Stylo & WebRender Embedding',
        url: 'https://docs.servo.org/architecture',
        history: ['https://docs.servo.org/architecture'],
        historyIndex: 0,
        parentId: 101,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 103,
        title: 'Servo + egui vs. Chromium Shell Benchmarks',
        url: 'https://benchmarks.webrender.io/frame-pacing',
        history: ['https://benchmarks.webrender.io/frame-pacing'],
        historyIndex: 0,
        parentId: 101,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [
      { name: 'servo_docs_theme', domain: 'docs.servo.org', value: 'dark', sameSite: 'Strict', httpOnly: false },
    ],
  },
  {
    id: 'ws-work',
    name: 'Work',
    accent: '#3B82F6',
    activeTabId: 201,
    splitTabId: 202,
    splitRatio: 0.5,
    tabs: [
      {
        id: 201,
        title: 'Servo + egui vs. Chromium Shell Benchmarks',
        url: 'https://benchmarks.webrender.io/frame-pacing',
        history: ['https://benchmarks.webrender.io/frame-pacing'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 202,
        title: 'Servo Constellation, Stylo & WebRender Embedding',
        url: 'https://docs.servo.org/architecture',
        history: ['https://docs.servo.org/architecture'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [
      { name: 'corp_sso', domain: 'docs.servo.org', value: 'work_iso', sameSite: 'Strict', httpOnly: true },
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
    ],
    cookies: [
      { name: 'cart_id', domain: 'shop.coppercraft.io', value: 'personal_7b1', sameSite: 'Lax', httpOnly: true },
    ],
  },
];

import { FilterRule } from '../types/browser';

export const DEFAULT_FILTER_RULES: FilterRule[] = [
  // EasyList Network Rules
  {
    id: 'el-1',
    raw: '||doubleclick.net^',
    listName: 'EasyList',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'el-2',
    raw: '||googlesyndication.com^',
    listName: 'EasyList',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'el-3',
    raw: '||adnxs.com^',
    listName: 'EasyList',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'el-4',
    raw: '||taboola.com^',
    listName: 'EasyList',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'el-5',
    raw: '||ads.coppercraft.io^',
    listName: 'EasyList',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'el-6',
    raw: '/ad-delivery/*.js$script',
    listName: 'EasyList',
    enabled: true,
    kind: 'network',
  },

  // EasyPrivacy Network Rules
  {
    id: 'ep-1',
    raw: '||google-analytics.com^',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'ep-2',
    raw: '||segment.io^',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'ep-3',
    raw: '||hotjar.com^',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'ep-4',
    raw: '||pixel.devstream.net^',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'ep-5',
    raw: '||telemetry.admetrics.co^',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'ep-6',
    raw: '/collect?v=$xmlhttprequest',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },
  {
    id: 'ep-7',
    raw: '||fingerprint.trackers.io^$script',
    listName: 'EasyPrivacy',
    enabled: true,
    kind: 'network',
  },

  // RustEdge Cosmetic Rules (Stylo User Stylesheet Injection)
  {
    id: 'cos-1',
    raw: 'news.rustwire.dev##.ad-banner',
    listName: 'RustEdge Cosmetic',
    enabled: true,
    kind: 'cosmetic',
  },
  {
    id: 'cos-2',
    raw: 'news.rustwire.dev##.sponsored-card',
    listName: 'RustEdge Cosmetic',
    enabled: true,
    kind: 'cosmetic',
  },
  {
    id: 'cos-3',
    raw: 'shop.coppercraft.io##.promo-banner',
    listName: 'RustEdge Cosmetic',
    enabled: true,
    kind: 'cosmetic',
  },
  {
    id: 'cos-4',
    raw: 'social.devstream.net##.promoted-post',
    listName: 'RustEdge Cosmetic',
    enabled: true,
    kind: 'cosmetic',
  },
  {
    id: 'cos-5',
    raw: '##.tracker-pixel-banner',
    listName: 'RustEdge Cosmetic',
    enabled: true,
    kind: 'cosmetic',
  },
];

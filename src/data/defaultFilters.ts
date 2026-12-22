import { FilterRule } from '../types/browser';

/**
 * Starter tracking-protection lists applied to the Rust engine. Rules can be
 * toggled, removed, or extended in Shield Lab; the engine recompiles the active
 * set whenever the configuration changes.
 */
export const DEFAULT_FILTER_RULES: FilterRule[] = [
  // Advertising networks
  { id: 'el-1', raw: '||doubleclick.net^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-2', raw: '||googlesyndication.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-3', raw: '||adservice.google.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-4', raw: '||adnxs.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-5', raw: '||taboola.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-6', raw: '||outbrain.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-7', raw: '||criteo.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-8', raw: '||amazon-adsystem.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-9', raw: '||pubmatic.com^', listName: 'EasyList', enabled: true, kind: 'network' },
  { id: 'el-10', raw: '||adsrvr.org^', listName: 'EasyList', enabled: true, kind: 'network' },

  // Analytics and telemetry
  { id: 'ep-1', raw: '||google-analytics.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-2', raw: '||googletagmanager.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-3', raw: '||segment.io^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-4', raw: '||mixpanel.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-5', raw: '||amplitude.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-6', raw: '||hotjar.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-7', raw: '||clarity.ms^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-8', raw: '||bat.bing.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-9', raw: '||scorecardresearch.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-10', raw: '||quantserve.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-11', raw: '||facebook.net^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
  { id: 'ep-12', raw: '||connect.facebook.net^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },

  // Cosmetic filters
  { id: 'cos-1', raw: '##.ad-banner', listName: 'RustEdge', enabled: true, kind: 'cosmetic' },
  { id: 'cos-2', raw: '##.adsbygoogle', listName: 'RustEdge', enabled: true, kind: 'cosmetic' },
  { id: 'cos-3', raw: '##.sponsored-content', listName: 'RustEdge', enabled: true, kind: 'cosmetic' },
];

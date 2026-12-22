import { FilterRule, RequestType, ShieldSettings, UnitTestResult } from '../types/browser';

export interface MatchCheckResult {
  blocked: boolean;
  matchedFilter: string | null;
  reason: 'rule_match' | 'shield_global_off' | 'site_exception' | 'clean_asset';
}

export function extractDomain(rawUrl: string): string {
  if (/^rustedge:\/\//i.test(rawUrl)) return '';
  try {
    const withProtocol = rawUrl.includes('://') ? rawUrl : `https://${rawUrl}`;
    return new URL(withProtocol).hostname.toLowerCase();
  } catch {
    return rawUrl.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  }
}

export function normalizeUrlInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return 'rustedge://newtab';
  if (/^(https?|rustedge):\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes('.') && !trimmed.includes(' ')) {
    return `https://${trimmed}`;
  }
  const params = new URLSearchParams();
  params.set('q', trimmed);
  return `https://duckduckgo.com/?${params.toString()}`;
}

export function classifyRuleKind(raw: string): 'network' | 'cosmetic' {
  const trimmed = raw.trim();
  if (trimmed.includes('##') || trimmed.includes('#@#')) {
    return 'cosmetic';
  }
  return 'network';
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesNetworkPattern(
  ruleRaw: string,
  requestUrl: string,
  sourceDomain: string,
  requestType: RequestType
): { matched: boolean; isException: boolean } {
  let pattern = ruleRaw.trim();
  if (!pattern || pattern.startsWith('!') || pattern.includes('##') || pattern.includes('#@#')) {
    return { matched: false, isException: false };
  }

  let isException = false;
  if (pattern.startsWith('@@')) {
    isException = true;
    pattern = pattern.slice(2);
  }

  // Parse optional $options
  let optionsPart = '';
  const dollarIdx = pattern.lastIndexOf('$');
  if (dollarIdx > 0) {
    optionsPart = pattern.slice(dollarIdx + 1);
    pattern = pattern.slice(0, dollarIdx);
  }

  const reqDomain = extractDomain(requestUrl);
  const lowerReqUrl = requestUrl.toLowerCase();

  if (optionsPart) {
    const opts = optionsPart.split(',').map((o) => o.trim().toLowerCase());
    const typeFilters: string[] = [];
    let requireThirdParty = false;

    for (const opt of opts) {
      if (opt === 'third-party' || opt === '3p') {
        requireThirdParty = true;
      } else if (
        ['script', 'image', 'xmlhttprequest', 'subdocument', 'stylesheet', 'beacon'].includes(opt)
      ) {
        typeFilters.push(opt);
      }
    }

    if (requireThirdParty && sourceDomain && (reqDomain === sourceDomain || reqDomain.endsWith(`.${sourceDomain}`))) {
      return { matched: false, isException };
    }

    if (typeFilters.length > 0 && !typeFilters.includes(requestType)) {
      return { matched: false, isException };
    }
  }

  // Domain anchor syntax: ||domain.com^
  if (pattern.startsWith('||')) {
    const body = pattern.slice(2);
    const hasEndCaret = body.endsWith('^');
    const cleanBody = hasEndCaret ? body.slice(0, -1) : body;
    const regexStr = escapeRegex(cleanBody)
      .replace(/\\\*/g, '.*')
      .replace(/\\\^/g, '([/?#:&]|$)');
    const anchoredRegex = new RegExp(
      `^https?://([a-z0-9-]+\\.)*${regexStr}${hasEndCaret ? '([/?#:&]|$)' : ''}`,
      'i'
    );
    return { matched: anchoredRegex.test(lowerReqUrl), isException };
  }

  // Generic wildcard / substring pattern
  const regexStr = escapeRegex(pattern)
    .replace(/\\\*/g, '.*')
    .replace(/\\\^/g, '([/?#:&]|$)');
  const genericRegex = new RegExp(regexStr, 'i');
  return { matched: genericRegex.test(lowerReqUrl), isException };
}

export function isShieldActiveForDomain(
  domain: string,
  settings: ShieldSettings,
  disabledSites: string[]
): boolean {
  if (!domain) return false;
  if (!settings.globalEnabled) return false;
  return !disabledSites.includes(domain.toLowerCase());
}

export function checkNetworkRequest(
  requestUrl: string,
  sourceUrl: string,
  requestType: RequestType,
  rules: FilterRule[],
  settings: ShieldSettings,
  disabledSites: string[]
): MatchCheckResult {
  const sourceDomain = extractDomain(sourceUrl);

  if (!settings.globalEnabled) {
    return { blocked: false, matchedFilter: null, reason: 'shield_global_off' };
  }

  if (disabledSites.includes(sourceDomain)) {
    return { blocked: false, matchedFilter: null, reason: 'site_exception' };
  }

  const activeNetworkRules = rules.filter((r) => r.enabled && r.kind === 'network');

  // Check exception rules (@@) first
  for (const rule of activeNetworkRules) {
    if (!rule.raw.trim().startsWith('@@')) continue;
    const res = matchesNetworkPattern(rule.raw, requestUrl, sourceDomain, requestType);
    if (res.matched && res.isException) {
      return { blocked: false, matchedFilter: rule.raw, reason: 'clean_asset' };
    }
  }

  // Check blocking rules
  for (const rule of activeNetworkRules) {
    if (rule.raw.trim().startsWith('@@')) continue;
    const res = matchesNetworkPattern(rule.raw, requestUrl, sourceDomain, requestType);
    if (res.matched) {
      return { blocked: true, matchedFilter: rule.raw, reason: 'rule_match' };
    }
  }

  return { blocked: false, matchedFilter: null, reason: 'clean_asset' };
}

export function cosmeticSelectorsForUrl(
  pageUrl: string,
  rules: FilterRule[],
  settings: ShieldSettings,
  disabledSites: string[]
): string[] {
  if (!settings.globalEnabled || !settings.cosmeticEnabled) return [];
  const domain = extractDomain(pageUrl);
  if (disabledSites.includes(domain)) return [];

  const hidden = new Set<string>();
  const excepted = new Set<string>();

  for (const rule of rules) {
    if (!rule.enabled || rule.kind !== 'cosmetic') continue;
    const raw = rule.raw.trim();

    if (raw.includes('#@#')) {
      const [domainsPart, selector] = raw.split('#@#');
      if (!selector) continue;
      if (!domainsPart || domainMatchesList(domain, domainsPart)) {
        excepted.add(selector.trim());
      }
      continue;
    }

    if (raw.includes('##')) {
      const [domainsPart, selector] = raw.split('##');
      if (!selector) continue;
      if (!domainsPart || domainMatchesList(domain, domainsPart)) {
        hidden.add(selector.trim());
      }
    }
  }

  for (const ex of excepted) {
    hidden.delete(ex);
  }

  return Array.from(hidden);
}

function domainMatchesList(currentDomain: string, domainsPart: string): boolean {
  const entries = domainsPart
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  for (const entry of entries) {
    if (currentDomain === entry || currentDomain.endsWith(`.${entry}`)) {
      return true;
    }
  }
  return false;
}

export function cosmeticCssForUrl(
  pageUrl: string,
  rules: FilterRule[],
  settings: ShieldSettings,
  disabledSites: string[]
): string | null {
  const selectors = cosmeticSelectorsForUrl(pageUrl, rules, settings, disabledSites);
  if (selectors.length === 0) return null;
  return `${selectors.join(', ')} { display: none !important; }`;
}

/**
 * Mirrors `cargo test -p privacy-shield` against the live client engine.
 */
export function runPrivacyShieldUnitTests(): UnitTestResult[] {
  const baseRules: FilterRule[] = [
    { id: 't1', raw: '||doubleclick.net^', listName: 'EasyList', enabled: true, kind: 'network' },
    { id: 't2', raw: '||analytics.example.com^', listName: 'EasyPrivacy', enabled: true, kind: 'network' },
    { id: 't3', raw: 'example.org##.ad-banner', listName: 'RustEdge', enabled: true, kind: 'cosmetic' },
    { id: 't4', raw: '@@||safe.doubleclick.net^', listName: 'Custom', enabled: true, kind: 'network' },
  ];
  const enabledSettings: ShieldSettings = {
    globalEnabled: true,
    cosmeticEnabled: true,
    lastFilterSync: new Date().toISOString(),
  };

  const results: UnitTestResult[] = [];

  // Test 1: Blocks tracker by default & emits match metadata
  const t1Start = performance.now();
  const r1 = checkNetworkRequest(
    'https://stats.doubleclick.net/pixel.js',
    'https://example.org/article',
    'script',
    baseRules,
    enabledSettings,
    []
  );
  results.push({
    name: 'tests::test_blocking_and_per_site_toggle::blocks_tracker_default',
    passed: r1.blocked && r1.matchedFilter === '||doubleclick.net^',
    durationMs: Math.max(0.08, +(performance.now() - t1Start).toFixed(2)),
    detail: r1.blocked
      ? `Matched rule ${r1.matchedFilter} for stats.doubleclick.net/pixel.js`
      : 'Expected request to be blocked',
  });

  // Test 2: Cosmetic CSS lookup generates Stylo rule
  const t2Start = performance.now();
  const css = cosmeticCssForUrl('https://example.org/article', baseRules, enabledSettings, []);
  results.push({
    name: 'tests::test_blocking_and_per_site_toggle::cosmetic_css_hides_ad_banner',
    passed: Boolean(css && css.includes('.ad-banner { display: none !important; }')),
    durationMs: Math.max(0.05, +(performance.now() - t2Start).toFixed(2)),
    detail: css ?? 'No cosmetic CSS returned',
  });

  // Test 3: Per-site redb exception allows request through
  const t3Start = performance.now();
  const r3 = checkNetworkRequest(
    'https://stats.doubleclick.net/pixel.js',
    'https://example.org/article',
    'script',
    baseRules,
    enabledSettings,
    ['example.org']
  );
  results.push({
    name: 'tests::test_blocking_and_per_site_toggle::per_site_exception_passes',
    passed: !r3.blocked && r3.reason === 'site_exception',
    durationMs: Math.max(0.04, +(performance.now() - t3Start).toFixed(2)),
    detail: 'disabled_sites["example.org"] bypassed network filtering cleanly',
  });

  // Test 4: Global master toggle off bypasses all rules
  const t4Start = performance.now();
  const r4 = checkNetworkRequest(
    'https://analytics.example.com/collect',
    'https://www.rust-lang.org/',
    'xmlhttprequest',
    baseRules,
    { ...enabledSettings, globalEnabled: false },
    []
  );
  results.push({
    name: 'tests::test_global_master_toggle_bypasses_engine',
    passed: !r4.blocked && r4.reason === 'shield_global_off',
    durationMs: Math.max(0.03, +(performance.now() - t4Start).toFixed(2)),
    detail: 'settings["global_enabled"] = false suspended pre-fetch checks',
  });

  // Test 5: Exception rule (@@) takes precedence over block rule
  const t5Start = performance.now();
  const r5 = checkNetworkRequest(
    'https://safe.doubleclick.net/health.js',
    'https://example.org/article',
    'script',
    baseRules,
    enabledSettings,
    []
  );
  results.push({
    name: 'tests::test_exception_rule_precedence',
    passed: !r5.blocked && r5.matchedFilter === '@@||safe.doubleclick.net^',
    durationMs: Math.max(0.06, +(performance.now() - t5Start).toFixed(2)),
    detail: 'Exception filter @@||safe.doubleclick.net^ overrode ||doubleclick.net^',
  });

  return results;
}

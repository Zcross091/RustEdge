import { FilterRule, RequestType, ShieldSettings } from '../types/browser';

export interface EngineTelemetryEvent {
  id: string;
  timestamp: string;
  requestUrl: string;
  sourceUrl: string;
  sourceDomain: string;
  requestType: string;
  matchedFilter: string | null;
  action: string;
  reason: string;
}

export interface EngineCheckResult {
  blocked: boolean;
  matchedFilter: string | null;
  reason: 'rule_match' | 'shield_global_off' | 'site_exception' | 'clean_asset';
}

const ENGINE_PORTS = Array.from({ length: 10 }, (_, index) => 47821 + index);

let activeBaseUrl: string | null = null;
let discoveryInFlight: Promise<string | null> | null = null;

interface RustEdgeWindow extends Window {
  __RUSTEDGE_ENGINE_TOKEN__?: string;
}

export function getEngineBaseUrl(): string | null {
  return activeBaseUrl;
}

function engineAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token =
    typeof window === 'undefined'
      ? undefined
      : (window as RustEdgeWindow).__RUSTEDGE_ENGINE_TOKEN__;
  return token ? { ...extra, 'X-RustEdge-Token': token } : extra;
}

async function probePort(port: number): Promise<string | null> {
  const base = `http://127.0.0.1:${port}`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 1200);
  try {
    const response = await fetch(`${base}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { engine?: string; ok?: boolean };
    if (payload.ok && payload.engine === 'rustedge-engine') {
      return base;
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Locate the local RustEdge engine (started by the desktop shell). The engine binds
 * the first free port in 47821-47830, so we probe that small range concurrently.
 */
export async function discoverEngine(force = false): Promise<string | null> {
  if (activeBaseUrl && !force) return activeBaseUrl;
  if (discoveryInFlight && !force) return discoveryInFlight;

  discoveryInFlight = (async () => {
    const attempts = await Promise.all(ENGINE_PORTS.map((port) => probePort(port)));
    activeBaseUrl = attempts.find((value): value is string => value !== null) ?? null;
    return activeBaseUrl;
  })();

  try {
    return await discoveryInFlight;
  } finally {
    discoveryInFlight = null;
  }
}

export function buildEnginePageUrl(
  baseUrl: string,
  logicalUrl: string,
  readerMode: boolean,
  reloadKey = 0,
  configVersion = 0
): string {
  const params = new URLSearchParams();
  params.set('url', logicalUrl);
  if (readerMode) params.set('reader', '1');
  if (reloadKey > 0) params.set('_r', String(reloadKey));
  if (configVersion > 0) params.set('_v', String(configVersion));
  return `${baseUrl}/page?${params.toString()}`;
}

export function buildEngineSearchUrl(baseUrl: string, query: string): string {
  const params = new URLSearchParams();
  params.set('q', query);
  return `${baseUrl}/search?${params.toString()}`;
}

export async function syncEngineConfig(
  baseUrl: string,
  rules: FilterRule[],
  settings: ShieldSettings,
  disabledSites: string[]
): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/config`, {
      method: 'POST',
      headers: engineAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        rules: rules.filter((rule) => rule.enabled).map((rule) => rule.raw),
        globalEnabled: settings.globalEnabled,
        cosmeticEnabled: settings.cosmeticEnabled,
        disabledSites,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchEngineTelemetry(
  baseUrl: string,
  limit = 200
): Promise<EngineTelemetryEvent[]> {
  try {
    const response = await fetch(`${baseUrl}/telemetry?limit=${limit}`, {
      cache: 'no-store',
      headers: engineAuthHeaders(),
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as EngineTelemetryEvent[];
    return Array.isArray(payload) ? payload : [];
  } catch {
    return [];
  }
}

export async function clearEngineTelemetry(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/telemetry/clear`, {
      method: 'POST',
      headers: engineAuthHeaders(),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function checkRequestViaEngine(
  baseUrl: string,
  requestUrl: string,
  sourceUrl: string,
  requestType: RequestType
): Promise<EngineCheckResult | null> {
  try {
    const response = await fetch(`${baseUrl}/check`, {
      method: 'POST',
      headers: engineAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ requestUrl, sourceUrl, requestType }),
    });
    if (!response.ok) return null;
    return (await response.json()) as EngineCheckResult;
  } catch {
    return null;
  }
}

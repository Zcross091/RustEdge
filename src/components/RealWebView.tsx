import React, {
  forwardRef,
  useEffect,
  useRef,
  useState,
  useCallback,
  useImperativeHandle,
  useMemo,
} from 'react';
import { Globe2, Search, ShieldCheck, ShieldAlert } from 'lucide-react';
import { BrowserTab } from '../types/browser';
import { buildEnginePageUrl } from '../engine/engineClient';
import { normalizeUrlInput } from '../engine/adblockEngine';
import { FAVORITE_SITES, NEW_TAB_URL } from '../data/sites';

interface RealWebViewProps {
  tab: BrowserTab;
  isFocused: boolean;
  engineBaseUrl: string | null;
  engineChecked: boolean;
  configVersion: number;
  onFocus: () => void;
  onLoadChange: (loading: boolean) => void;
  onNavigate: (url: string) => void;
  onUrlChange?: (url: string) => void;
  onTitleChange?: (title: string) => void;
  onMemoryUpdate?: (usedMB: number | null) => void;
  onCanGoBackChange?: (canGoBack: boolean) => void;
  onCanGoForwardChange?: (canGoForward: boolean) => void;
}

interface RealWebViewHandle {
  navigate: (url: string) => void;
  reload: () => void;
  goBack: () => void;
  goForward: () => void;
}

interface EngineMessage {
  source?: string;
  type?: string;
  url?: string;
  title?: string;
}

const NewTabPage: React.FC<{
  engineBaseUrl: string | null;
  engineChecked: boolean;
  onNavigate: (url: string) => void;
}> = ({ engineBaseUrl, engineChecked, onNavigate }) => {
  const [query, setQuery] = useState('');

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    onNavigate(normalizeUrlInput(query));
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#1b1b1b] text-white">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-8 py-12">
        <div className="mb-8">
          <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-[#8E8E8E]">
            <span>RustEdge</span>
            <span className="text-[#4CC2FF]">Engine</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Browse without being tracked unknowingly.
          </h1>
          <p className="mt-2 text-sm text-[#A8A8A8]">
            Pages and search results are fetched in Rust with tracker filtering, no
            cookies, no referrer, and no remote JavaScript.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mb-4 flex h-12 items-center gap-2 rounded-full border border-white/10 bg-[#242424] px-4 shadow-inner focus-within:border-[#4CC2FF] focus-within:ring-1 focus-within:ring-[#4CC2FF]/40"
        >
          <Search className="h-4 w-4 shrink-0 text-[#4CC2FF]" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the web or enter an address"
            aria-label="Search or enter address"
            autoFocus
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-[#8E8E8E] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-full bg-[#0078D4] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1084DD] cursor-pointer"
          >
            Search
          </button>
        </form>

        <div className="mb-8 flex items-center gap-2 text-xs">
          {engineBaseUrl ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3CCB7F]/25 bg-[#3CCB7F]/10 px-2.5 py-1 text-[#3CCB7F]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Rust engine connected on {engineBaseUrl.replace('http://', '')}
            </span>
          ) : engineChecked ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCE100]/25 bg-[#FCE100]/10 px-2.5 py-1 text-[#FCE100]">
              <ShieldAlert className="h-3.5 w-3.5" />
              Rust engine not detected — pages open directly in the webview
            </span>
          ) : (
            <span className="text-[#8E8E8E]">Connecting to Rust engine...</span>
          )}
        </div>

        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#8E8E8E]">
          Favorites
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FAVORITE_SITES.map((site) => (
            <button
              key={site.url}
              type="button"
              onClick={() => onNavigate(site.url)}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/8 bg-[#242424] px-3 py-3 text-left transition-colors hover:border-white/16 hover:bg-[#2b2b2b] cursor-pointer"
            >
              <Globe2 className="h-4 w-4 text-[#4CC2FF]" />
              <span className="w-full truncate text-xs font-medium text-white">
                {site.title}
              </span>
              <span className="w-full truncate font-mono text-[10px] text-[#8E8E8E]">
                {site.domain}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const RealWebView: React.ForwardRefExoticComponent<
  RealWebViewProps & React.RefAttributes<RealWebViewHandle>
> = forwardRef(
  (
    {
      tab,
      isFocused,
      engineBaseUrl,
      engineChecked,
      configVersion,
      onFocus,
      onLoadChange,
      onNavigate,
      onUrlChange,
      onTitleChange,
      onMemoryUpdate,
    },
    ref,
  ) => {
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);
    const logicalUrlRef = useRef(tab.url);
    const titleRef = useRef(tab.title);

    logicalUrlRef.current = tab.url;
    titleRef.current = tab.title;

    const isNewTab = !tab.url || tab.url === NEW_TAB_URL;
    const directFallback = !isNewTab && !engineBaseUrl && engineChecked;

    const frameSrc = useMemo(() => {
      if (isNewTab) return null;
      if (engineBaseUrl) {
        return buildEnginePageUrl(engineBaseUrl, tab.url, tab.readerMode, 0, configVersion);
      }
      if (engineChecked) return tab.url;
      return null;
    }, [isNewTab, engineBaseUrl, engineChecked, tab.url, tab.readerMode, configVersion]);

    useImperativeHandle(ref, () => ({
      navigate: (url: string) => {
        onNavigate(url);
      },
      reload: () => {
        setReloadKey((value) => value + 1);
        setIsLoading(true);
        onLoadChange(true);
      },
      goBack: () => {
        // History is owned by the workspace store so engine-proxied pages stay in sync.
      },
      goForward: () => {
        // History is owned by the workspace store so engine-proxied pages stay in sync.
      },
    }));

    const handleLoad = useCallback(() => {
      setIsLoading(false);
      onLoadChange(false);
      onMemoryUpdate?.(null);
    }, [onLoadChange, onMemoryUpdate]);

    const handleError = useCallback(() => {
      setIsLoading(false);
      onLoadChange(false);
    }, [onLoadChange]);

    // Engine-rendered documents report their logical URL and title via postMessage.
    useEffect(() => {
      const handleMessage = (event: MessageEvent) => {
        const frame = frameRef.current;
        if (!frame || event.source !== frame.contentWindow) return;
        const data = event.data as EngineMessage | null;
        if (!data || data.source !== 'rustedge-engine' || data.type !== 'navigate') return;

        const nextTitle = typeof data.title === 'string' ? data.title.trim() : '';
        if (nextTitle && nextTitle !== titleRef.current) {
          titleRef.current = nextTitle;
          onTitleChange?.(nextTitle);
        }

        const nextUrl = typeof data.url === 'string' ? data.url.trim() : '';
        if (
          nextUrl &&
          /^https?:\/\//i.test(nextUrl) &&
          nextUrl !== logicalUrlRef.current
        ) {
          logicalUrlRef.current = nextUrl;
          onUrlChange?.(nextUrl);
        }
      };

      window.addEventListener('message', handleMessage);
      return () => window.removeEventListener('message', handleMessage);
    }, [onTitleChange, onUrlChange]);

    useEffect(() => {
      if (isNewTab) return;
      setIsLoading(true);
      onLoadChange(true);
      return () => {
        // Loading state is cleared by the next load event.
      };
    }, [tab.url, tab.readerMode, engineBaseUrl, isNewTab, onLoadChange]);

    return (
      <div
        onClick={onFocus}
        className={`relative h-full overflow-hidden bg-[#1b1b1b] ${
          isFocused ? 'ring-1 ring-inset ring-[#4CC2FF]/35' : ''
        }`}
      >
        {isNewTab ? (
          <NewTabPage
            engineBaseUrl={engineBaseUrl}
            engineChecked={engineChecked}
            onNavigate={onNavigate}
          />
        ) : frameSrc ? (
          <>
            {directFallback && (
              <div className="flex h-6 items-center justify-center gap-1.5 border-b border-[#8a6d1f]/40 bg-[#FCE100]/10 px-3 text-[11px] text-[#FCE100]">
                <ShieldAlert className="h-3 w-3 shrink-0" />
                Rust engine offline — direct webview fallback (sites may refuse framing)
              </div>
            )}
            <iframe
              key={`${frameSrc}#${reloadKey}`}
              ref={frameRef}
              title={tab.title}
              src={frameSrc}
              sandbox="allow-same-origin allow-scripts allow-forms"
              referrerPolicy="no-referrer"
              onLoad={handleLoad}
              onError={handleError}
              className="h-full w-full border-0 bg-white"
              style={{ height: directFallback ? 'calc(100% - 1.5rem)' : '100%' }}
            />
          </>
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-sm text-[#A8A8A8]">
            <div>
              <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-[#4CC2FF]" />
              {engineChecked
                ? 'Unable to open this address.'
                : 'Starting privacy engine...'}
            </div>
          </div>
        )}
        {isLoading && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-transparent">
            <div className="h-full w-1/3 animate-pulse bg-[#4CC2FF]" />
          </div>
        )}
      </div>
    );
  }
);

export type { RealWebViewHandle };

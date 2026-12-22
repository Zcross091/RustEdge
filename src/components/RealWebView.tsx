import React, {
  forwardRef,
  useEffect,
  useRef,
  useState,
  useCallback,
  useImperativeHandle,
} from 'react';
import { BrowserTab } from '../types/browser';

interface RealWebViewProps {
  tab: BrowserTab;
  isFocused: boolean;
  onFocus: () => void;
  onLoadChange: (loading: boolean) => void;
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

export const RealWebView: React.ForwardRefExoticComponent<
  RealWebViewProps & React.RefAttributes<RealWebViewHandle>
> = forwardRef(
  (
    {
      tab,
      isFocused,
      onFocus,
      onLoadChange,
      onUrlChange,
      onTitleChange,
      onMemoryUpdate,
      onCanGoBackChange,
      onCanGoForwardChange,
    },
    ref,
  ) => {
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const memoryIntervalRef = useRef<number | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    // Expose navigation functions to parent via ref
    useImperativeHandle(ref, () => ({
      navigate: (url: string) => {
        const iframe = frameRef.current;
        if (iframe) {
          setIsLoading(true);
          onLoadChange(true);
          iframe.src = url;
        }
      },
      reload: () => {
        const iframe = frameRef.current;
        if (iframe) {
          setIsLoading(true);
          onLoadChange(true);
          iframe.src = iframe.src; // Reload current URL
        }
      },
      goBack: () => {
        const iframe = frameRef.current;
        if (iframe && iframe.contentWindow) {
          try {
            iframe.contentWindow.history.back();
          } catch (e) {
            // Cross-origin access denied
          }
        }
      },
      goForward: () => {
        const iframe = frameRef.current;
        if (iframe && iframe.contentWindow) {
          try {
            iframe.contentWindow.history.forward();
          } catch (e) {
            // Cross-origin access denied
          }
        }
      },
    }));

    // Handle iframe load
    const handleLoad = useCallback(() => {
      setIsLoading(false);
      onLoadChange(false);

      // Try to get initial title and URL
      try {
        const iframe = frameRef.current;
        if (iframe && iframe.contentWindow) {
          const doc = iframe.contentDocument || iframe.contentWindow.document;
          if (onTitleChange && doc) {
            onTitleChange(doc.title || tab.title);
          }
          if (onUrlChange && iframe.contentWindow.location) {
            onUrlChange(iframe.contentWindow.location.href);
          }
        }
      } catch (e) {
        // Cross-origin access denied - expected for external sites
      }

      // Start memory polling
      startMemoryPolling();
    }, [onLoadChange, onTitleChange, onUrlChange, tab.title]);

    // Handle iframe error
    const handleError = useCallback(() => {
      setIsLoading(false);
      onLoadChange(false);
    }, [onLoadChange]);

    // Start polling memory from the iframe
    const startMemoryPolling = useCallback(() => {
      if (memoryIntervalRef.current) {
        window.clearInterval(memoryIntervalRef.current);
      }

      memoryIntervalRef.current = window.setInterval(() => {
        try {
          const iframe = frameRef.current;
          if (iframe && iframe.contentWindow) {
            const perf =
              iframe.contentWindow.performance as
                | Performance
                | { memory?: { usedJSHeapSize: number } };
            if (
              perf &&
              'memory' in perf &&
              perf.memory &&
              typeof perf.memory.usedJSHeapSize === 'number'
            ) {
              const usedMB = Math.round(perf.memory.usedJSHeapSize / 1024 / 1024);
              onMemoryUpdate?.(usedMB);
            } else {
              onMemoryUpdate?.(null);
            }
          }
        } catch (e) {
          // Cross-origin or not available
          onMemoryUpdate?.(null);
        }
      }, 3000); // Poll every 3 seconds
    }, [onMemoryUpdate]);

    // Cleanup on unmount or URL change
    useEffect(() => {
      setIsLoading(true);
      onLoadChange(true);

      // Clean up previous interval
      if (memoryIntervalRef.current) {
        window.clearInterval(memoryIntervalRef.current);
        memoryIntervalRef.current = null;
      }

      return () => {
        if (memoryIntervalRef.current) {
          window.clearInterval(memoryIntervalRef.current);
          memoryIntervalRef.current = null;
        }
      };
    }, [tab.url, onLoadChange]);

    return (
      <div
        onClick={onFocus}
        className={`h-full overflow-hidden bg-white ${
          isFocused ? 'ring-1 ring-inset ring-[#4CC2FF]/35' : ''
        }`}
      >
        <iframe
          ref={frameRef}
          title={tab.title}
          src={tab.url}
          sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-presentation allow-top-navigation allow-top-navigation-by-user-activation"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={handleLoad}
          onError={handleError}
          className="h-full w-full border-0"
        />
      </div>
    );
  }
);

// Re-export handle type
export type { RealWebViewHandle };
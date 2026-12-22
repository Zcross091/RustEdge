import { Workspace } from '../types/browser';

export interface FavoriteSite {
  title: string;
  url: string;
  domain: string;
  description: string;
}

export const NEW_TAB_URL = 'rustedge://newtab';

export const FAVORITE_SITES: FavoriteSite[] = [
  {
    title: 'Rust Programming Language',
    url: 'https://www.rust-lang.org/',
    domain: 'www.rust-lang.org',
    description: 'Official Rust language site',
  },
  {
    title: 'The Rust Programming Language Book',
    url: 'https://doc.rust-lang.org/book/',
    domain: 'doc.rust-lang.org',
    description: 'Learn Rust from the official book',
  },
  {
    title: 'docs.rs',
    url: 'https://docs.rs/',
    domain: 'docs.rs',
    description: 'API documentation for Rust crates',
  },
  {
    title: 'crates.io',
    url: 'https://crates.io/',
    domain: 'crates.io',
    description: 'The Rust package registry',
  },
  {
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/',
    domain: 'developer.mozilla.org',
    description: 'Web platform documentation',
  },
  {
    title: 'Hacker News',
    url: 'https://news.ycombinator.com/',
    domain: 'news.ycombinator.com',
    description: 'Tech and startup news',
  },
  {
    title: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Rust_(programming_language)',
    domain: 'en.wikipedia.org',
    description: 'Rust (programming language)',
  },
  {
    title: 'DuckDuckGo',
    url: 'https://duckduckgo.com/',
    domain: 'duckduckgo.com',
    description: 'Private web search',
  },
];

export function titleForUrl(rawUrl: string): string {
  const url = rawUrl.trim();
  if (!url || url === NEW_TAB_URL) return 'New Tab';
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname.endsWith('duckduckgo.com') &&
      parsed.searchParams.has('q')
    ) {
      return `${parsed.searchParams.get('q')} - DuckDuckGo`;
    }
    return parsed.hostname.replace(/^www\./, '') || 'New Tab';
  } catch {
    return url;
  }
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
        title: 'New Tab',
        url: NEW_TAB_URL,
        history: [NEW_TAB_URL],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [],
  },
  {
    id: 'ws-work',
    name: 'Work',
    accent: '#3B82F6',
    activeTabId: 201,
    splitTabId: null,
    splitRatio: 0.5,
    tabs: [
      {
        id: 201,
        title: 'Rust Programming Language',
        url: 'https://www.rust-lang.org/',
        history: ['https://www.rust-lang.org/'],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
      {
        id: 202,
        title: 'New Tab',
        url: NEW_TAB_URL,
        history: [NEW_TAB_URL],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [],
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
        title: 'New Tab',
        url: NEW_TAB_URL,
        history: [NEW_TAB_URL],
        historyIndex: 0,
        readerMode: false,
        lastEvaluatedAt: Date.now(),
      },
    ],
    cookies: [],
  },
];

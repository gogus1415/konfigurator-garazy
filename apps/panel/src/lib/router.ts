import { useEffect, useState } from 'react';

/** Minimal hash router: #/, #/inquiries/<id>, #/reset/<token>, with query after "?". */
export interface Route {
  path: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [p = '', q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function navigate(path: string, query?: URLSearchParams, replace = false) {
  const q = query && [...query.keys()].length ? `?${query.toString()}` : '';
  const url = `#/${path.replace(/^\//, '')}${q}`;
  if (replace) window.history.replaceState(null, '', url);
  else window.location.hash = url;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

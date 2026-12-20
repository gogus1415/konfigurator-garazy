/**
 * Garage configurator embed.
 *
 *   <div id="garage-configurator"></div>
 *   <script src="https://<domena>/embed.js" data-tenant="demo" async></script>
 *
 * Optional attributes: data-lang="pl|de", data-target="#selector", data-height="640".
 * Events for the host page's analytics: `garage:ready`, `garage:inquiry_sent`
 * (CustomEvent on window and on the container; also pushed to window.dataLayer).
 */
import { iframeHeight, isMobile, type GarageMessage, parseMessage } from './logic';

declare global {
  interface Window {
    dataLayer?: unknown[];
    __garageEmbedLoaded?: boolean;
  }
}

(function () {
  const script = document.currentScript as HTMLScriptElement | null;
  if (!script || window.__garageEmbedLoaded) return;
  window.__garageEmbedLoaded = true;

  const origin = new URL(script.src).origin;
  const tenant = script.dataset.tenant ?? 'demo';
  const lang = script.dataset.lang;
  const fixedHeight = Number(script.dataset.height) || 0;

  function mount() {
    const host = document.querySelector<HTMLElement>(
      script!.dataset.target ?? '#garage-configurator',
    );
    if (!host) {
      console.warn('[garage] brak kontenera #garage-configurator');
      return;
    }
    const page = new URLSearchParams(window.location.search);
    const src = new URL('/', origin);
    src.searchParams.set('tenant', tenant);
    src.searchParams.set('embed', '1');
    if (lang) src.searchParams.set('lang', lang);
    // Shared links that point at the host page keep the configuration.
    for (const k of ['k', 'c']) {
      const v = page.get(k);
      if (v) src.searchParams.set(k, v);
    }

    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;width:100%';
    const frame = document.createElement('iframe');
    frame.src = src.toString();
    frame.title = 'Konfigurator garażu 3D';
    frame.allow = 'xr-spatial-tracking; fullscreen; web-share; clipboard-write';
    frame.setAttribute('loading', 'lazy');
    frame.style.cssText = 'display:block;width:100%;border:0;background:#eef0f2';

    // Mobile: a full-width bar under the inline preview; in full screen the same bar
    // sits on top with "Zamknij", so it never covers the configurator's own controls.
    const btn = document.createElement('button');
    btn.type = 'button';
    const BAR = 52;
    const barCss =
      'display:block;width:100%;height:' +
      BAR +
      'px;border:0;border-top:1px solid #e3e5e8;background:#fff;color:#1e2226;font:500 15px system-ui,sans-serif;cursor:pointer';

    let full = false;
    let contentHeight = 0;
    let prevOverflow = '';

    const layout = () => {
      const mobile = isMobile(window.innerWidth);
      btn.style.cssText = barCss;
      if (!mobile && !full) btn.style.display = 'none';
      if (full) {
        wrap.style.cssText =
          'position:fixed;inset:0;z-index:2147483646;background:#fff;padding-top:env(safe-area-inset-top)';
        wrap.prepend(btn);
        btn.style.borderTop = '0';
        btn.style.borderBottom = '1px solid #e3e5e8';
        btn.textContent = 'Zamknij konfigurator';
        frame.style.height = 'calc(100% - ' + BAR + 'px)';
        return;
      }
      wrap.style.cssText = 'position:relative;width:100%';
      wrap.append(btn);
      btn.textContent = 'Otwórz na pełnym ekranie';
      const h = fixedHeight || iframeHeight(host.clientWidth, window.innerHeight, contentHeight);
      frame.style.height = `${h}px`;
    };

    const setFull = (v: boolean) => {
      full = v;
      if (v) {
        prevOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
      } else document.documentElement.style.overflow = prevOverflow;
      layout();
    };
    btn.addEventListener('click', () => setFull(!full));
    document.addEventListener('keydown', (e) => {
      if (full && e.key === 'Escape') setFull(false);
    });

    const emit = (msg: GarageMessage) => {
      const name = `garage:${msg.type}`;
      const detail = { ...msg.data, tenant };
      window.dispatchEvent(new CustomEvent(name, { detail }));
      host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
      if (Array.isArray(window.dataLayer))
        window.dataLayer.push({ event: `garage_${msg.type}`, ...detail });
    };

    window.addEventListener('message', (e) => {
      if (e.origin !== origin || e.source !== frame.contentWindow) return;
      const msg = parseMessage(e.data);
      if (!msg) return;
      if (msg.type === 'resize') {
        contentHeight = Number(msg.data.height) || 0;
        layout();
      } else if (msg.type === 'fullscreen') setFull(Boolean(msg.data.on));
      else emit(msg);
    });
    window.addEventListener('resize', layout);

    wrap.append(frame, btn);
    host.replaceChildren(wrap);
    layout();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();

import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-500.css';
import '@fontsource/ibm-plex-sans/latin-ext-600.css';
import blachotka from './img/logo-blachotka.svg?raw';
import garaznik from './img/logo-garaznik.svg?raw';
import modrogar from './img/logo-modrogar.svg?raw';
import wiatowisko from './img/logo-wiatowisko.svg?raw';
import demoFilm from './img/demo.mp4';
import offer from './przykladowa-oferta.pdf';

/** Filled in by the API (see publicSite in apps/api/src/routes/site.ts). */
interface SiteData {
  phone?: string;
  hours?: string;
  company?: string;
  /** Address of the AR film; a picture stands there without it. */
  film?: string | null;
  pricing?: {
    setup: number | null;
    monthly: number;
    monthlyFrom: boolean;
    net: boolean;
    freeMonths: number;
    freeFor: number | null;
    note: string;
  } | null;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends HTMLElement = HTMLElement>(sel: string) =>
  Array.from(document.querySelectorAll<T>(sel));
const show = (el: HTMLElement, text: string) => {
  el.textContent = text;
  el.hidden = !text;
};

/* ---------------------------------------------------------------- settings */

const site = JSON.parse($('site-data').textContent || '{}') as SiteData;

if (site.phone) {
  for (const a of all<HTMLAnchorElement>('[data-phone]')) {
    a.href = `tel:${site.phone.replace(/[^+\d]/g, '')}`;
    a.textContent = site.phone;
    a.setAttribute('aria-label', `Zadzwoń: ${site.phone}`);
    a.hidden = false;
  }
  for (const a of all<HTMLAnchorElement>('[data-call]')) {
    a.href = `tel:${site.phone.replace(/[^+\d]/g, '')}`;
    a.hidden = false;
  }
  for (const el of all('[data-phone-box]')) el.hidden = false;
  show($('c-hours'), site.hours ?? '');
}
for (const a of all<HTMLAnchorElement>('[data-offer]')) a.href = offer;
if (site.company) for (const el of all('[data-company]')) el.textContent = site.company;
if (site.pricing) {
  const { setup, monthly, monthlyFrom, net, freeMonths, freeFor, note } = site.pricing;
  const zl = (n: number) => `${n.toLocaleString('pl-PL')} zł`;
  const vat = net ? ' netto' : '';
  for (const el of all('[data-pricing]')) el.hidden = false;
  if (setup === null) all('[data-setup]').forEach((el) => el.remove());
  else $('p-setup').textContent = `${zl(setup)}${vat}`;
  $('p-monthly').textContent = `${monthlyFrom ? 'od ' : ''}${zl(monthly)}${vat}`;
  if (freeMonths > 0) {
    $('p-free').hidden = false;
    $('p-free-label').textContent =
      freeMonths === 1 ? 'Pierwszy miesiąc' : `Darmowe miesiące: ${freeMonths}`;
    $('p-free-for').textContent = freeFor
      ? `Dla pierwszych ${freeFor} firm, w zamian za opinię i zgodę na pokazanie firmy jako przykładu.`
      : 'Sprawdzasz konfigurator bez opłaty miesięcznej.';
    $('p-monthly-label').textContent = 'Potem co miesiąc';
  }
  $('h-price-short').textContent =
    `${monthlyFrom ? 'Od ' : ''}${zl(monthly)}${vat} miesięcznie${freeMonths === 1 && freeFor ? `, pierwszy miesiąc 0 zł dla ${freeFor} firm` : ''}.`;
  show($('p-note'), note);
}

/**
 * Plays a silent film while it is on screen, unless the visitor prefers no motion or paused it.
 * When the phone refuses (iPhone in low power mode), the first picture simply stays.
 */
function playOnScreen(video: HTMLVideoElement): boolean {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  let ours = false;
  let stopped = false;
  video.addEventListener('pause', () => {
    if (!ours) stopped = true;
    ours = false;
  });
  video.addEventListener('play', () => (stopped = false));
  new IntersectionObserver(
    ([e]) => {
      if (e!.isIntersecting && !stopped) void video.play().catch(() => {});
      else if (!e!.isIntersecting && !video.paused) {
        ours = true;
        video.pause();
      }
    },
    { threshold: 0.4 },
  ).observe(video);
  return true;
}

/* ---------------------------------------------------------------- live preview */

const DEFAULT_COLOR = '#D9480F';
const LOGO_MAX = 4 * 1024 * 1024;
const LOGO_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};
const brand = { name: '', accent: DEFAULT_COLOR, logo: '' };
/** Model shown with a sample brand; sent once, so that it never undoes the visitor's changes. */
let preset = '';
let frame: HTMLIFrameElement | null = null;

/** White or dark text, whichever reads better on the colour (WCAG contrast). */
function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.21 ? '#1E2226' : '#FFFFFF';
}

const mock = $('mock');
function paint() {
  const { style } = document.documentElement;
  style.setProperty('--brand', brand.accent);
  const label = brand.name || 'Twoja firma';
  const box = $('m-name');
  if (brand.logo) {
    const img = new Image();
    img.src = brand.logo;
    img.alt = label;
    box.replaceChildren(img);
  } else box.textContent = label;
  // Without a logo the first letter on the brand colour stands in for it.
  const mark = $('m-mark');
  mark.hidden = !!brand.logo;
  mark.textContent = label.charAt(0).toUpperCase();
  style.setProperty('--on-brand', readableOn(brand.accent));
  frame?.contentWindow?.postMessage(
    {
      source: 'garage-site',
      type: 'brand',
      brand: {
        brandName: label,
        accent: brand.accent,
        logo: brand.logo ? { url: brand.logo, alt: label } : null,
      },
      preset,
    },
    window.location.origin,
  );
  if ($('m-view').classList.contains('is-ready')) preset = '';
}

window.addEventListener('message', (e) => {
  if (!frame || e.source !== frame.contentWindow || e.origin !== window.location.origin) return;
  const type = (e.data as { type?: unknown } | null)?.type;
  if (type !== 'ready') return;
  $('m-view').classList.add('is-ready');
  paint();
});

function startFrame() {
  if (frame) return;
  frame = document.createElement('iframe');
  frame.src = '/?tenant=demo&embed=1&lang=pl';
  frame.title = 'Konfigurator garażu 3D';
  frame.allow = 'xr-spatial-tracking; fullscreen; web-share; clipboard-write';
  $('m-view').append(frame);
}

// On a phone a short film stands in for the live configurator; wide screens never load it.
const demo = $<HTMLVideoElement>('m-demo');
const startDemo = () => {
  if (demo.src) return;
  demo.src = demoFilm;
  if (!playOnScreen(demo)) return;
  const pause = $('m-pause');
  pause.addEventListener('click', () => (demo.paused ? void demo.play() : demo.pause()));
  demo.addEventListener('playing', () => {
    pause.hidden = false;
    pause.textContent = 'Zatrzymaj animację';
  });
  demo.addEventListener('pause', () => (pause.textContent = 'Włącz animację'));
};

// On a phone the 3D scene would catch the finger while scrolling, so there it opens full screen.
const wide = window.matchMedia('(min-width: 900px)');
const setFull = (on: boolean) => {
  mock.classList.toggle('is-full', on);
  document.documentElement.classList.toggle('no-scroll', on);
  for (const el of all('body > *, main > section, .hero > *'))
    if (!el.contains(mock) && el.tagName !== 'SCRIPT') el.inert = on;
  $(on ? 'm-close' : 'm-start').focus();
};
$('m-start').addEventListener('click', () => {
  startFrame();
  if (!wide.matches) setFull(true);
});
$('m-close').addEventListener('click', () => setFull(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && mock.classList.contains('is-full')) setFull(false);
});
const autoStart = () => {
  if (!wide.matches) return startDemo();
  if (mock.classList.contains('is-full')) setFull(false);
  startFrame();
};
wide.addEventListener('change', autoStart);
if (document.readyState === 'complete') autoStart();
else window.addEventListener('load', autoStart);

$('brand').addEventListener('submit', (e) => e.preventDefault());
$<HTMLInputElement>('b-name').addEventListener('input', (e) => {
  brand.name = (e.target as HTMLInputElement).value.trim();
  // A sample logo does not belong to the name being typed.
  if (samples.some((b) => b.getAttribute('aria-pressed') === 'true')) {
    brand.logo = '';
    $('b-logo-btn').textContent = 'Wgraj logo';
    markSample('');
  }
  paint();
});
const own = $<HTMLInputElement>('b-own');
const radios = all<HTMLInputElement>('input[name="color"]');
for (const r of radios)
  r.addEventListener('change', () => {
    brand.accent = r.value;
    own.parentElement!.classList.remove('is-on');
    paint();
  });
own.addEventListener('input', () => {
  for (const r of radios) r.checked = false;
  own.parentElement!.classList.add('is-on');
  brand.accent = own.value.toUpperCase();
  paint();
});

const logoInput = $<HTMLInputElement>('b-logo');
logoInput.addEventListener('change', () => {
  const file = logoInput.files?.[0];
  if (!file) return;
  // Some phones report no type for files from a cloud drive, so the extension counts too.
  const mime = Object.values(LOGO_TYPES).includes(file.type)
    ? file.type
    : LOGO_TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!mime) return show($('b-error'), 'Wybierz plik PNG, JPG, WebP albo SVG.');
  if (file.size > LOGO_MAX) return show($('b-error'), 'Plik jest za duży (maksymalnie 4 MB).');
  const reader = new FileReader();
  reader.onerror = () => show($('b-error'), 'Nie udało się odczytać tego pliku.');
  reader.onload = () => {
    const raw = String(reader.result);
    const url = `data:${mime};base64,${raw.slice(raw.indexOf(',') + 1)}`;
    const probe = new Image();
    probe.onerror = () =>
      show($('b-error'), 'Nie udało się odczytać tego pliku. Zapisz logo jako PNG.');
    probe.onload = () => {
      show($('b-error'), '');
      brand.logo = url;
      markSample('');
      $('b-logo-btn').textContent = 'Zmień logo';
      paint();
    };
    probe.src = url;
  };
  reader.readAsDataURL(file);
});

/** Invented brands: one tap shows the same product in different colours. */
const SAMPLES: Record<
  string,
  {
    name: string;
    accent: string;
    svg: string;
    preset: string;
  }
> = {
  modrogar: {
    name: 'Modrogar',
    accent: '#13447C',
    svg: modrogar,
    preset: 'modern-plaski',
  },
  blachotka: {
    name: 'Blachotka',
    accent: '#B3121D',
    svg: blachotka,
    preset: 'klasyczny',
  },
  wiatowisko: {
    name: 'Wiatowisko',
    accent: '#1F6B3A',
    svg: wiatowisko,
    preset: 'wiata-podwojna',
  },
  garaznik: {
    name: 'Garażnik',
    accent: '#383E42',
    svg: garaznik,
    preset: 'garaz-wiatka',
  },
};
const samples = all<HTMLButtonElement>('[data-sample]');
const markSample = (id: string) => {
  for (const b of samples) b.setAttribute('aria-pressed', String(b.dataset.sample === id));
};
markSample('');
for (const b of samples)
  b.addEventListener('click', () => {
    const id = b.dataset.sample!;
    const s = SAMPLES[id]!;
    brand.name = s.name;
    brand.accent = s.accent;
    brand.logo = `data:image/svg+xml;base64,${btoa(s.svg)}`;
    preset = s.preset;
    $<HTMLInputElement>('b-name').value = s.name;
    for (const r of radios) r.checked = r.value === s.accent;
    own.parentElement!.classList.remove('is-on');
    $('b-logo-btn').textContent = 'Zmień logo';
    show($('b-error'), '');
    markSample(id);
    paint();
  });

/* ---------------------------------------------------------------- demo panel */

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-garage': '1' },
    body: JSON.stringify(body),
  });

for (const b of all<HTMLButtonElement>('[data-demo]'))
  b.addEventListener('click', async () => {
    const error = $('demo-error');
    const fail = (text: string) => {
      show(error, text);
      error.scrollIntoView({ block: 'center' });
    };
    show(error, '');
    b.disabled = true;
    try {
      const r = await post('/api/panel/auth/demo', {
        ...(brand.name ? { name: brand.name } : {}),
        ...(brand.accent !== DEFAULT_COLOR ? { accent: brand.accent } : {}),
        ...(brand.logo ? { logo: brand.logo } : {}),
      });
      if (r.ok) {
        window.location.href = '/panel/';
        return;
      }
      fail(
        r.status === 429
          ? 'Zbyt wiele wejść z tego adresu. Spróbuj ponownie za godzinę.'
          : 'Panel demo jest chwilowo niedostępny. Spróbuj ponownie za chwilę.',
      );
    } catch {
      fail('Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.');
    } finally {
      b.disabled = false;
    }
  });

/* ---------------------------------------------------------------- AR film */

if (site.film) {
  const video = $<HTMLVideoElement>('film-video');
  // The fragment makes iPhones show the first frame instead of an empty box.
  video.src = `${site.film}#t=0.1`;
  video.hidden = false;
  $('ar-img').hidden = true;
  playOnScreen(video);
}

/* ---------------------------------------------------------------- contact form */

// The next ten working days, starting tomorrow.
const day = $<HTMLSelectElement>('l-day');
const pad = (n: number) => String(n).padStart(2, '0');
for (let i = 1, n = 0; n < 10; i++) {
  const d = new Date();
  d.setDate(d.getDate() + i);
  if (d.getDay() === 0 || d.getDay() === 6) continue;
  const value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const text = d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  day.add(new Option(text, value));
  n++;
}

const form = $<HTMLFormElement>('lead');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const error = $('l-error');
  const name = $<HTMLInputElement>('l-name');
  const phone = $<HTMLInputElement>('l-phone');
  const email = $<HTMLInputElement>('l-email');
  const badName = data.name!.trim().length < 2;
  const badPhone =
    !/^[+0-9 ()-]+$/.test(data.phone!.trim()) || data.phone!.replace(/\D/g, '').length < 9;
  name.setAttribute('aria-invalid', String(badName));
  phone.setAttribute('aria-invalid', String(badPhone));
  const noEmail = data.emailConsent === 'on' && !data.email!.trim();
  const badEmail = noEmail || !email.checkValidity();
  email.setAttribute('aria-invalid', String(badEmail));
  if (badName || badPhone) {
    show(error, badName ? 'Wpisz imię i nazwisko.' : 'Wpisz numer telefonu, co najmniej 9 cyfr.');
    (badName ? name : phone).focus();
    return;
  }
  if (badEmail) {
    show(
      error,
      noEmail
        ? 'Wpisz adres e-mail albo odznacz zgodę na ofertę e-mailem.'
        : 'Popraw adres e-mail, na przykład biuro@firma.pl.',
    );
    email.focus();
    return;
  }
  show(error, '');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  button.disabled = true;
  const call = site.phone ? ` Możesz też zadzwonić: ${site.phone}.` : '';
  try {
    const r = await post('/api/public/leads', {
      ...data,
      email: data.email!.trim(),
      consent: data.consent === 'on',
      emailConsent: data.emailConsent === 'on',
    });
    if (!r.ok) {
      show(
        error,
        r.status === 429
          ? `Z tego adresu wysłano już kilka zgłoszeń. Spróbuj za godzinę.${call}`
          : `Nie udało się zapisać zgłoszenia. Sprawdź dane i spróbuj ponownie.${call}`,
      );
      return;
    }
    $('l-summary').textContent =
      `Oddzwonię na numer ${data.phone!.trim()}, żeby potwierdzić termin.`;
    form.hidden = true;
    $('l-done').hidden = false;
    $('l-done').focus();
  } catch {
    show(error, `Nie udało się połączyć z serwerem. Spróbuj ponownie.${call}`);
  } finally {
    button.disabled = false;
  }
});

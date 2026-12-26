// Runs before every page request on Cloudflare Pages.
//
// 1. The search-friendly addresses (/about/, /services/...) open the app itself.
//    Each one gets its own title, description and text for search engines.
// 2. Link previews (WhatsApp, Facebook, X, Google) use the carousel pictures
//    the admin set, so a changed picture shows up in previews too.

import { SEO_PAGES } from './_seoPages';

declare const HTMLRewriter: any;

const SITE = 'https://wonahealth.com';
const DEFAULT_IMAGE = `${SITE}/og-image.png`;
const HOME_JSON =
  'https://skthogttabcvfvhqujra.supabase.co/storage/v1/object/public/vitanova-assets/site/home.json';

// Which carousel picture each address uses for its preview
const SLIDE_FOR_PAGE: Record<string, string> = {
  '/': 'call-doctor',
  '/about/': 'about-app',
  '/services/online-doctor/': 'call-doctor',
  '/services/home-nursing/': 'bedside-care',
  '/services/clinics-near-me/': 'nearby-clinics',
  '/services/maternal-care/': 'call-doctor'
};

interface Ctx {
  request: Request;
  next: () => Promise<Response>;
  env: { ASSETS: { fetch: (req: Request | string) => Promise<Response> } };
}

const normalise = (pathname: string): string | null => {
  if (pathname === '/' || pathname === '/index.html') return '/';
  const p = pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  return SEO_PAGES[p] ? p : null;
};

const isWebImage = (u: unknown): u is string => typeof u === 'string' && /^https:\/\//.test(u);

/** The picture the admin set for this page, if any */
const previewImage = async (page: string): Promise<string | null> => {
  try {
    const res = await fetch(HOME_JSON, { cf: { cacheTtl: 120, cacheEverything: true } } as RequestInit);
    if (!res.ok) return null;
    const json: any = await res.json();
    const slides: any[] = Array.isArray(json?.slides) ? json.slides : [];
    const wanted = slides.find((s) => s?.id === SLIDE_FOR_PAGE[page]);
    if (isWebImage(wanted?.image)) return wanted.image;
    const first = slides.find((s) => s?.id === 'call-doctor') || slides[0];
    return isWebImage(first?.image) ? first.image : null;
  } catch {
    return null;
  }
};

const setAttr = (name: string, value: string) => ({
  element(el: any) {
    el.setAttribute(name, value);
  }
});

export async function onRequest(context: Ctx): Promise<Response> {
  const { request } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') return context.next();

  const url = new URL(request.url);
  const page = normalise(url.pathname);
  if (!page) return context.next();

  // Every one of these addresses serves the app
  const [appRes, image] = await Promise.all([
    page === '/' ? context.next() : context.env.ASSETS.fetch(new URL('/', url).toString()),
    previewImage(page)
  ]);
  if (appRes.status !== 200 || !(appRes.headers.get('content-type') || '').includes('text/html')) return appRes;

  const shareImage = image || DEFAULT_IMAGE;
  let rw = new HTMLRewriter()
    .on('meta[property="og:image"]', setAttr('content', shareImage))
    .on('meta[name="twitter:image"]', setAttr('content', shareImage));
  if (image) {
    // The size tags only describe the default banner
    rw = rw.on('meta[property="og:image:width"], meta[property="og:image:height"]', {
      element(el: any) {
        el.remove();
      }
    });
  }

  const seo = SEO_PAGES[page];
  if (seo) {
    const pageUrl = `${SITE}${page}`;
    rw = rw
      .on('title', { element: (el: any) => el.setInnerContent(seo.title) })
      .on('meta[name="description"]', setAttr('content', seo.description))
      .on('link[rel="canonical"]', setAttr('href', pageUrl))
      .on('meta[property="og:url"]', setAttr('content', pageUrl))
      .on('meta[property="og:type"]', setAttr('content', seo.ogType))
      .on('meta[property="og:title"]', setAttr('content', seo.title))
      .on('meta[property="og:description"]', setAttr('content', seo.description))
      .on('meta[name="twitter:title"]', setAttr('content', seo.title))
      .on('meta[name="twitter:description"]', setAttr('content', seo.description))
      .on('head', {
        element(el: any) {
          el.append(`<script type="application/ld+json">${seo.jsonld}</script>`, { html: true });
        }
      })
      // Search engines read this text; the app replaces it as soon as it starts
      .on('#root', { element: (el: any) => el.setInnerContent(`<main>${seo.body}</main>`, { html: true }) });
  }

  const out = rw.transform(appRes);
  const headers = new Headers(out.headers);
  headers.delete('ETag');
  headers.delete('Content-Length');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(out.body, { status: 200, headers });
}

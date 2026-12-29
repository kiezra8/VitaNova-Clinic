var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/pages-ECgddN/functionsWorker-0.9320212021934375.mjs
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var CREDENTIAL_TTL_SEC = 12 * 60 * 60;
var PROVIDER_TIMEOUT_MS = 6e3;
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
var json = /* @__PURE__ */ __name2((body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS }
}), "json");
var onRequestOptions = /* @__PURE__ */ __name2(() => new Response(null, { status: 204, headers: CORS }), "onRequestOptions");
function toBase64(buf) {
  let bin = "";
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin);
}
__name(toBase64, "toBase64");
__name2(toBase64, "toBase64");
function clean(list) {
  const arr = Array.isArray(list) ? list : list ? [list] : [];
  const out = [];
  for (const s of arr) {
    if (!s) continue;
    const urls = (Array.isArray(s.urls) ? s.urls : [s.urls ?? s.url]).filter(
      (u) => typeof u === "string" && !/:53(\?|$)/.test(u)
    );
    if (urls.length) out.push({ ...s, urls });
  }
  return out;
}
__name(clean, "clean");
__name2(clean, "clean");
async function fetchJson(url, init) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
__name(fetchJson, "fetchJson");
__name2(fetchJson, "fetchJson");
async function meteredIceServers(domain, apiKey) {
  const host = domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const data = await fetchJson(
    `https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`
  );
  return clean(data?.iceServers ?? data);
}
__name(meteredIceServers, "meteredIceServers");
__name2(meteredIceServers, "meteredIceServers");
var rmsCache = null;
var RMS_CACHE_MS = 60 * 60 * 1e3;
var RMS_CACHE_URL = "https://vitanova-turn-cache.internal/metered-realtime";
async function rmsFetchOnce(skId, skSecret) {
  const peer = "turn-" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
  const { token } = await fetchJson("https://rms.metered.ca/v1/tokens", {
    method: "POST",
    headers: { Authorization: `Bearer ${skId}:${skSecret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ peerId: peer, expiresInSec: 120 })
  });
  if (!token) throw new Error("no token");
  const res = await fetch(`https://rms.metered.ca/v1?token=${encodeURIComponent(token)}`, {
    headers: { Upgrade: "websocket" }
  });
  const ws = res.webSocket;
  if (!ws) throw new Error(`no websocket (HTTP ${res.status})`);
  const ice = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("welcome timeout")), PROVIDER_TIMEOUT_MS);
    ws.addEventListener("message", (ev) => {
      try {
        const raw = typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data);
        const msg = JSON.parse(raw);
        if (msg?.type !== "welcome") return;
        clearTimeout(timer);
        resolve(clean(msg.metadata?.iceServers));
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
    ws.addEventListener("close", (ev) => {
      clearTimeout(timer);
      reject(new Error(`closed before welcome (${ev?.code ?? "?"})`));
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("websocket error"));
    });
  });
  ws.accept();
  try {
    const list = await ice;
    if (!list.length) throw new Error("welcome had no relay servers");
    return list;
  } finally {
    try {
      ws.close(1e3, "done");
    } catch {
    }
  }
}
__name(rmsFetchOnce, "rmsFetchOnce");
__name2(rmsFetchOnce, "rmsFetchOnce");
async function meteredRealtimeIceServers(skId, skSecret) {
  if (rmsCache && Date.now() - rmsCache.at < RMS_CACHE_MS) return rmsCache.ice;
  const cache = globalThis.caches?.default;
  try {
    const hit = await cache?.match(RMS_CACHE_URL);
    if (hit) {
      const ice = clean(await hit.json());
      if (ice.length) {
        rmsCache = { at: Date.now(), ice };
        return ice;
      }
    }
  } catch {
  }
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ice = await rmsFetchOnce(skId, skSecret);
      rmsCache = { at: Date.now(), ice };
      try {
        await cache?.put(
          RMS_CACHE_URL,
          new Response(JSON.stringify(ice), { headers: { "Cache-Control": `max-age=${RMS_CACHE_MS / 1e3}` } })
        );
      } catch {
      }
      return ice;
    } catch (err) {
      lastErr = err;
    }
  }
  if (rmsCache && Date.now() - rmsCache.at < 20 * 60 * 60 * 1e3) return rmsCache.ice;
  throw lastErr;
}
__name(meteredRealtimeIceServers, "meteredRealtimeIceServers");
__name2(meteredRealtimeIceServers, "meteredRealtimeIceServers");
function staticIceServers(urls, username, credential) {
  const list = urls.split(",").map((u) => u.trim()).filter(Boolean);
  return list.length ? clean([{ urls: list, username, credential }]) : [];
}
__name(staticIceServers, "staticIceServers");
__name2(staticIceServers, "staticIceServers");
async function cloudflareIceServers(keyId, apiToken) {
  const data = await fetchJson(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: CREDENTIAL_TTL_SEC })
    }
  );
  return clean(data?.iceServers);
}
__name(cloudflareIceServers, "cloudflareIceServers");
__name2(cloudflareIceServers, "cloudflareIceServers");
async function ownRelayIceServers(host, secret) {
  const expiry = Math.floor(Date.now() / 1e3) + CREDENTIAL_TTL_SEC;
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
  const username = `${expiry}:vitanova-${rand}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const credential = toBase64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(username)));
  return [
    {
      urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`],
      username,
      credential
    }
  ];
}
__name(ownRelayIceServers, "ownRelayIceServers");
__name2(ownRelayIceServers, "ownRelayIceServers");
async function onRequestGet(context) {
  const e = context.env;
  const v = /* @__PURE__ */ __name2((s) => s?.trim() || "", "v");
  const jobs = [];
  if (v(e.CLOUDFLARE_TURN_KEY_ID) && v(e.CLOUDFLARE_TURN_API_TOKEN))
    jobs.push({ name: "cloudflare", run: /* @__PURE__ */ __name2(() => cloudflareIceServers(v(e.CLOUDFLARE_TURN_KEY_ID), v(e.CLOUDFLARE_TURN_API_TOKEN)), "run") });
  if (v(e.METERED_SK_ID) && v(e.METERED_SK_SECRET))
    jobs.push({ name: "metered-realtime", run: /* @__PURE__ */ __name2(() => meteredRealtimeIceServers(v(e.METERED_SK_ID), v(e.METERED_SK_SECRET)), "run") });
  if (v(e.METERED_DOMAIN) && v(e.METERED_API_KEY))
    jobs.push({ name: "metered", run: /* @__PURE__ */ __name2(() => meteredIceServers(v(e.METERED_DOMAIN), v(e.METERED_API_KEY)), "run") });
  if (v(e.TURN_URLS) && v(e.TURN_USERNAME) && v(e.TURN_CREDENTIAL))
    jobs.push({ name: "static", run: /* @__PURE__ */ __name2(() => staticIceServers(v(e.TURN_URLS), v(e.TURN_USERNAME), v(e.TURN_CREDENTIAL)), "run") });
  if (!jobs.length && v(e.TURN_HOST) && v(e.TURN_SECRET))
    jobs.push({ name: "own", run: /* @__PURE__ */ __name2(() => ownRelayIceServers(v(e.TURN_HOST), v(e.TURN_SECRET)), "run") });
  if (!jobs.length) return json({ error: "TURN relay is not configured." }, 503);
  const results = await Promise.allSettled(jobs.map((j) => Promise.resolve().then(j.run)));
  const iceServers = [];
  const failed = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") iceServers.push(...r.value);
    else {
      const reason = String(r.reason?.message ?? r.reason).slice(0, 160);
      failed.push({ provider: jobs[i].name, reason });
      console.error(`[VitaNova TURN] ${jobs[i].name} failed`, reason);
    }
  });
  if (!iceServers.length) return json({ error: "No TURN relay is reachable right now.", failed }, 502);
  return json({ iceServers });
}
__name(onRequestGet, "onRequestGet");
__name2(onRequestGet, "onRequestGet");
var SEO_PAGES = {
  "/about/": {
    "tab": "home",
    "title": "About WonaHealth \u2014 Digital Healthcare for Uganda",
    "description": "WonaHealth is a Ugandan digital health service connecting patients with doctors, nurses, midwives and carers by chat, voice and video.",
    "ogType": "article",
    "jsonld": '[{"@context": "https://schema.org", "@type": "MedicalWebPage", "name": "About WonaHealth", "url": "https://wonahealth.com/about/", "description": "WonaHealth is a Ugandan digital health service connecting patients with doctors, nurses, midwives and carers by chat, voice and video.", "inLanguage": "en", "isPartOf": {"@id": "https://wonahealth.com/#website"}, "publisher": {"@type": "MedicalOrganization", "name": "WonaHealth", "url": "https://wonahealth.com/"}}, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "WonaHealth", "item": "https://wonahealth.com/"}, {"@type": "ListItem", "position": 2, "name": "About WonaHealth", "item": "https://wonahealth.com/about/"}]}]',
    "body": `<h1>About WonaHealth</h1>
<p>WonaHealth makes it easy to reach trusted health workers from your phone. We connect patients in Uganda with doctors, nurses, midwives, physiotherapists and carers by chat, voice and video.</p>
<h2>What WonaHealth offers</h2><ul><li>Call a doctor 24/7</li><li>Bedside nurses and nannies</li><li>Appointment requests</li><li>Nearby clinics map</li><li>Personal health records that work offline</li><li>Smartwatch heart-rate tracking</li><li>Six languages: English, Luganda, Swahili, Runyankole, Lusoga and Acholi</li></ul>
<h2>Your privacy</h2><p>Calls are never recorded and contact details are hidden in chat. Read our <a href="/privacy">privacy policy</a>.</p>
<a class="cta" href="/">Open WonaHealth \u2014 it's free</a>

<h2>More from WonaHealth</h2><nav class="more"><a href="/services/online-doctor/">Talk to a doctor online, any time</a><a href="/services/home-nursing/">Home nursing and bedside carers</a><a href="/services/clinics-near-me/">Find clinics near you</a><a href="/services/maternal-care/">Midwives and maternal care</a><a href="/about/">About WonaHealth</a></nav>`
  },
  "/services/online-doctor/": {
    "tab": "consultation",
    "title": "Talk to a Doctor Online in Uganda \u2014 Video, Voice or Chat | WonaHealth",
    "description": "See a doctor from your phone in Uganda. Start a video or voice call or send a message on WonaHealth, any time of day. No queue, no travel.",
    "ogType": "article",
    "jsonld": '[{"@context": "https://schema.org", "@type": "MedicalWebPage", "name": "Talk to a doctor online, any time", "url": "https://wonahealth.com/services/online-doctor/", "description": "See a doctor from your phone in Uganda. Start a video or voice call or send a message on WonaHealth, any time of day. No queue, no travel.", "inLanguage": "en", "isPartOf": {"@id": "https://wonahealth.com/#website"}, "publisher": {"@type": "MedicalOrganization", "name": "WonaHealth", "url": "https://wonahealth.com/"}}, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "WonaHealth", "item": "https://wonahealth.com/"}, {"@type": "ListItem", "position": 2, "name": "Talk to a doctor online, any time", "item": "https://wonahealth.com/services/online-doctor/"}]}, {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "Can I talk to a doctor online in Uganda?", "acceptedAnswer": {"@type": "Answer", "text": "Yes. On WonaHealth you can video call, voice call or message a doctor from your phone at any time."}}, {"@type": "Question", "name": "Are WonaHealth calls recorded?", "acceptedAnswer": {"@type": "Answer", "text": "No. Voice and video travel live between the two phones and are not stored."}}, {"@type": "Question", "name": "Which languages can I use?", "acceptedAnswer": {"@type": "Answer", "text": "The app is available in English, Luganda, Swahili, Runyankole, Lusoga and Acholi."}}]}]',
    "body": `<h1>Talk to a doctor online, any time</h1>
<p>With WonaHealth you can reach a doctor from your phone wherever you are in Uganda \u2014 at home, at work or while travelling. Choose a doctor, then start a <b>video call</b>, a <b>voice call</b> or a <b>text chat</b>.</p>
<h2>How it works</h2><ol><li>Open WonaHealth and create a free account.</li><li>Go to <b>Call Doctor</b> and pick a doctor by name or specialty.</li><li>Tap the video, phone or message button. The doctor answers in the app.</li></ol>
<h2>Good for</h2><ul><li>Fever, cough, stomach problems and other everyday illness</li><li>Follow-up on blood pressure, diabetes and other long-term conditions</li><li>Questions about medicines and test results</li><li>Advice on whether you need to visit a clinic in person</li></ul>
<h2>Works on mobile data</h2><p>WonaHealth calls are built for Ugandan networks. When a direct connection isn't possible, the call is carried through a secure relay so it still goes through. Calls are never recorded.</p>
<h2>Book for later</h2><p>Prefer a set time? Choose the days and time of day that suit you and the doctor confirms, or suggests another time.</p>
<a class="cta" href="/">Open WonaHealth \u2014 it's free</a>
<h2>Questions</h2><h3>Can I talk to a doctor online in Uganda?</h3><p>Yes. On WonaHealth you can video call, voice call or message a doctor from your phone at any time.</p><h3>Are WonaHealth calls recorded?</h3><p>No. Voice and video travel live between the two phones and are not stored.</p><h3>Which languages can I use?</h3><p>The app is available in English, Luganda, Swahili, Runyankole, Lusoga and Acholi.</p>
<h2>More from WonaHealth</h2><nav class="more"><a href="/services/online-doctor/">Talk to a doctor online, any time</a><a href="/services/home-nursing/">Home nursing and bedside carers</a><a href="/services/clinics-near-me/">Find clinics near you</a><a href="/services/maternal-care/">Midwives and maternal care</a><a href="/about/">About WonaHealth</a></nav>`
  },
  "/services/home-nursing/": {
    "tab": "homecare",
    "title": "Home Nursing and Carers in Kampala and Uganda | WonaHealth",
    "description": "Message bedside nurses and nannies through WonaHealth for home care support in Uganda. Arrange visits and follow-up without sharing your phone number.",
    "ogType": "article",
    "jsonld": '[{"@context": "https://schema.org", "@type": "MedicalWebPage", "name": "Home nursing and bedside carers", "url": "https://wonahealth.com/services/home-nursing/", "description": "Message bedside nurses and nannies through WonaHealth for home care support in Uganda. Arrange visits and follow-up without sharing your phone number.", "inLanguage": "en", "isPartOf": {"@id": "https://wonahealth.com/#website"}, "publisher": {"@type": "MedicalOrganization", "name": "WonaHealth", "url": "https://wonahealth.com/"}}, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "WonaHealth", "item": "https://wonahealth.com/"}, {"@type": "ListItem", "position": 2, "name": "Home nursing and bedside carers", "item": "https://wonahealth.com/services/home-nursing/"}]}, {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "How do I find a home nurse in Uganda?", "acceptedAnswer": {"@type": "Answer", "text": "Open WonaHealth, go to Bedside Nurses & Nannies and send a message to a carer."}}]}]',
    "body": `<h1>Home nursing and bedside carers</h1>
<p>Looking after someone at home? WonaHealth connects you with <b>bedside nurses and nannies</b> who can support recovery, older relatives and people living with long-term illness.</p>
<h2>What you can do</h2><ul><li>Message a nurse or carer directly in the app</li><li>Request an appointment on the days that suit you</li><li>Keep vital signs such as blood pressure and glucose in one place so carers can follow progress</li></ul>
<h2>Private by design</h2><p>Phone numbers and email addresses are automatically hidden in chat, so your contact details stay private.</p>
<a class="cta" href="/">Open WonaHealth \u2014 it's free</a>
<h2>Questions</h2><h3>How do I find a home nurse in Uganda?</h3><p>Open WonaHealth, go to Bedside Nurses & Nannies and send a message to a carer.</p>
<h2>More from WonaHealth</h2><nav class="more"><a href="/services/online-doctor/">Talk to a doctor online, any time</a><a href="/services/home-nursing/">Home nursing and bedside carers</a><a href="/services/clinics-near-me/">Find clinics near you</a><a href="/services/maternal-care/">Midwives and maternal care</a><a href="/about/">About WonaHealth</a></nav>`
  },
  "/services/clinics-near-me/": {
    "tab": "family",
    "title": "Clinics Near Me in Uganda \u2014 Map and Directions | WonaHealth",
    "description": "Find clinics near you in Uganda on a live map. WonaHealth shows nearby clinics using your location, so you can get care quickly.",
    "ogType": "article",
    "jsonld": '[{"@context": "https://schema.org", "@type": "MedicalWebPage", "name": "Find clinics near you", "url": "https://wonahealth.com/services/clinics-near-me/", "description": "Find clinics near you in Uganda on a live map. WonaHealth shows nearby clinics using your location, so you can get care quickly.", "inLanguage": "en", "isPartOf": {"@id": "https://wonahealth.com/#website"}, "publisher": {"@type": "MedicalOrganization", "name": "WonaHealth", "url": "https://wonahealth.com/"}}, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "WonaHealth", "item": "https://wonahealth.com/"}, {"@type": "ListItem", "position": 2, "name": "Find clinics near you", "item": "https://wonahealth.com/services/clinics-near-me/"}]}, {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "How do I find a clinic near me in Uganda?", "acceptedAnswer": {"@type": "Answer", "text": "Open WonaHealth and tap Nearby Clinics. Allow location to see clinics around you on the map."}}]}]',
    "body": `<h1>Find clinics near you</h1>
<p>Need to be seen in person? The <b>Nearby Clinics</b> map in WonaHealth shows clinics around you. Allow location and the map centres on where you are.</p>
<h2>Your location stays on your phone</h2><p>WonaHealth uses your location only on your device to show the map. It is not saved on our servers.</p>
<div class="em"><b>Emergency?</b> Call <b>999</b> or <b>112</b> straight away. The emergency buttons in WonaHealth work even without an account.</div>
<a class="cta" href="/">Open WonaHealth \u2014 it's free</a>
<h2>Questions</h2><h3>How do I find a clinic near me in Uganda?</h3><p>Open WonaHealth and tap Nearby Clinics. Allow location to see clinics around you on the map.</p>
<h2>More from WonaHealth</h2><nav class="more"><a href="/services/online-doctor/">Talk to a doctor online, any time</a><a href="/services/home-nursing/">Home nursing and bedside carers</a><a href="/services/clinics-near-me/">Find clinics near you</a><a href="/services/maternal-care/">Midwives and maternal care</a><a href="/about/">About WonaHealth</a></nav>`
  },
  "/services/maternal-care/": {
    "tab": "consultation",
    "title": "Talk to a Midwife Online \u2014 Pregnancy and Maternal Care | WonaHealth",
    "description": "Message or call a midwife on WonaHealth for pregnancy questions, antenatal follow-up and newborn care in Uganda.",
    "ogType": "article",
    "jsonld": '[{"@context": "https://schema.org", "@type": "MedicalWebPage", "name": "Midwives and maternal care", "url": "https://wonahealth.com/services/maternal-care/", "description": "Message or call a midwife on WonaHealth for pregnancy questions, antenatal follow-up and newborn care in Uganda.", "inLanguage": "en", "isPartOf": {"@id": "https://wonahealth.com/#website"}, "publisher": {"@type": "MedicalOrganization", "name": "WonaHealth", "url": "https://wonahealth.com/"}}, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "WonaHealth", "item": "https://wonahealth.com/"}, {"@type": "ListItem", "position": 2, "name": "Midwives and maternal care", "item": "https://wonahealth.com/services/maternal-care/"}]}, {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "Can I talk to a midwife online?", "acceptedAnswer": {"@type": "Answer", "text": "Yes. WonaHealth lets you message or call a midwife from your phone."}}]}]',
    "body": `<h1>Midwives and maternal care</h1>
<p>Pregnancy brings lots of questions. On WonaHealth you can reach a <b>midwife</b> by chat or call for advice during pregnancy, after birth and while caring for your newborn.</p>
<h2>Know the danger signs</h2><p>Bleeding, convulsions, a severe headache, fever, or waters breaking early are emergencies. <b>Call 999 or 112</b> and go to the nearest health facility.</p>
<a class="cta" href="/">Open WonaHealth \u2014 it's free</a>
<h2>Questions</h2><h3>Can I talk to a midwife online?</h3><p>Yes. WonaHealth lets you message or call a midwife from your phone.</p>
<h2>More from WonaHealth</h2><nav class="more"><a href="/services/online-doctor/">Talk to a doctor online, any time</a><a href="/services/home-nursing/">Home nursing and bedside carers</a><a href="/services/clinics-near-me/">Find clinics near you</a><a href="/services/maternal-care/">Midwives and maternal care</a><a href="/about/">About WonaHealth</a></nav>`
  }
};
var SITE = "https://wonahealth.com";
var DEFAULT_IMAGE = `${SITE}/og-image.png`;
var HOME_JSON = "https://skthogttabcvfvhqujra.supabase.co/storage/v1/object/public/vitanova-assets/site/home.json";
var SLIDE_FOR_PAGE = {
  "/": "call-doctor",
  "/about/": "about-app",
  "/services/online-doctor/": "call-doctor",
  "/services/home-nursing/": "bedside-care",
  "/services/clinics-near-me/": "nearby-clinics",
  "/services/maternal-care/": "call-doctor"
};
var normalise = /* @__PURE__ */ __name2((pathname) => {
  if (pathname === "/" || pathname === "/index.html") return "/";
  const p = pathname.replace(/\/index\.html$/, "/").replace(/\/?$/, "/");
  return SEO_PAGES[p] ? p : null;
}, "normalise");
var isWebImage = /* @__PURE__ */ __name2((u) => typeof u === "string" && /^https:\/\//.test(u), "isWebImage");
var previewImage = /* @__PURE__ */ __name2(async (page) => {
  try {
    const res = await fetch(HOME_JSON, { cf: { cacheTtl: 120, cacheEverything: true } });
    if (!res.ok) return null;
    const json2 = await res.json();
    const slides = Array.isArray(json2?.slides) ? json2.slides : [];
    const wanted = slides.find((s) => s?.id === SLIDE_FOR_PAGE[page]);
    if (isWebImage(wanted?.image)) return wanted.image;
    const first = slides.find((s) => s?.id === "call-doctor") || slides[0];
    return isWebImage(first?.image) ? first.image : null;
  } catch {
    return null;
  }
}, "previewImage");
var setAttr = /* @__PURE__ */ __name2((name, value) => ({
  element(el) {
    el.setAttribute(name, value);
  }
}), "setAttr");
async function onRequest(context) {
  const { request } = context;
  if (request.method !== "GET" && request.method !== "HEAD") return context.next();
  const url = new URL(request.url);
  const page = normalise(url.pathname);
  if (!page) return context.next();
  const [appRes, image] = await Promise.all([
    page === "/" ? context.next() : context.env.ASSETS.fetch(new URL("/", url).toString()),
    previewImage(page)
  ]);
  if (appRes.status !== 200 || !(appRes.headers.get("content-type") || "").includes("text/html")) return appRes;
  const shareImage = image || DEFAULT_IMAGE;
  let rw = new HTMLRewriter().on('meta[property="og:image"]', setAttr("content", shareImage)).on('meta[name="twitter:image"]', setAttr("content", shareImage));
  if (image) {
    rw = rw.on('meta[property="og:image:width"], meta[property="og:image:height"]', {
      element(el) {
        el.remove();
      }
    });
  }
  const seo = SEO_PAGES[page];
  if (seo) {
    const pageUrl = `${SITE}${page}`;
    rw = rw.on("title", { element: /* @__PURE__ */ __name2((el) => el.setInnerContent(seo.title), "element") }).on('meta[name="description"]', setAttr("content", seo.description)).on('link[rel="canonical"]', setAttr("href", pageUrl)).on('meta[property="og:url"]', setAttr("content", pageUrl)).on('meta[property="og:type"]', setAttr("content", seo.ogType)).on('meta[property="og:title"]', setAttr("content", seo.title)).on('meta[property="og:description"]', setAttr("content", seo.description)).on('meta[name="twitter:title"]', setAttr("content", seo.title)).on('meta[name="twitter:description"]', setAttr("content", seo.description)).on("head", {
      element(el) {
        el.append(`<script type="application/ld+json">${seo.jsonld}<\/script>`, { html: true });
      }
    }).on("#root", { element: /* @__PURE__ */ __name2((el) => el.setInnerContent(`<main>${seo.body}</main>`, { html: true }), "element") });
  }
  const out = rw.transform(appRes);
  const headers = new Headers(out.headers);
  headers.delete("ETag");
  headers.delete("Content-Length");
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return new Response(out.body, { status: 200, headers });
}
__name(onRequest, "onRequest");
__name2(onRequest, "onRequest");
var routes = [
  {
    routePath: "/api/turn",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet]
  },
  {
    routePath: "/api/turn",
    mountPath: "/api",
    method: "OPTIONS",
    middlewares: [],
    modules: [onRequestOptions]
  },
  {
    routePath: "/",
    mountPath: "/",
    method: "",
    middlewares: [onRequest],
    modules: []
  }
];
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
__name2(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name2(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name2(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name2(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name2(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name2(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
__name2(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
__name2(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name2(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
__name2(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
__name2(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
__name2(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
__name2(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
__name2(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
__name2(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
__name2(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");
__name2(pathToRegexp, "pathToRegexp");
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function getOriginalPathPrefix(requestPath, normalizedPrefix) {
  let end = 0;
  for (let index = 0; index < normalizedPrefix.length; index++) {
    end++;
    if (normalizedPrefix[index] === "/") {
      while (requestPath[end] === "/") {
        end++;
      }
    }
  }
  return requestPath.slice(0, end);
}
__name(getOriginalPathPrefix, "getOriginalPathPrefix");
__name2(getOriginalPathPrefix, "getOriginalPathPrefix");
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  const normalizedRequestPath = requestPath.replace(/\/+/g, "/");
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath) || routeMatcher(normalizedRequestPath);
    const originalMountMatch = mountMatcher(requestPath);
    const mountMatchResult = originalMountMatch || mountMatcher(normalizedRequestPath);
    if (matchResult && mountMatchResult) {
      const path = originalMountMatch ? originalMountMatch.path : getOriginalPathPrefix(requestPath, mountMatchResult.path);
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
__name2(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name2(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name2(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name2((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
var drainBody = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
__name2(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = pages_template_worker_default;
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
__name2(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
__name2(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");
__name2(__facade_invoke__, "__facade_invoke__");
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  static {
    __name(this, "___Facade_ScheduledController__");
  }
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name2(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name2(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name2(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
__name2(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name2((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name2((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
__name2(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default2 = drainBody2;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError2(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError2(e.cause)
  };
}
__name(reduceError2, "reduceError");
var jsonError2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError2(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default2 = jsonError2;

// .wrangler/tmp/bundle-EoLKqn/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__2 = [
  middleware_ensure_req_body_drained_default2,
  middleware_miniflare3_json_error_default2
];
var middleware_insertion_facade_default2 = middleware_loader_entry_default;

// ../../AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__2 = [];
function __facade_register__2(...args) {
  __facade_middleware__2.push(...args.flat());
}
__name(__facade_register__2, "__facade_register__");
function __facade_invokeChain__2(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__2(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__2, "__facade_invokeChain__");
function __facade_invoke__2(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__2(request, env, ctx, dispatch, [
    ...__facade_middleware__2,
    finalMiddleware
  ]);
}
__name(__facade_invoke__2, "__facade_invoke__");

// .wrangler/tmp/bundle-EoLKqn/middleware-loader.entry.ts
var __Facade_ScheduledController__2 = class ___Facade_ScheduledController__2 {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__2)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler2(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__2(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__2(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler2, "wrapExportedHandler");
function wrapWorkerEntrypoint2(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__2(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__2(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint2, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY2;
if (typeof middleware_insertion_facade_default2 === "object") {
  WRAPPED_ENTRY2 = wrapExportedHandler2(middleware_insertion_facade_default2);
} else if (typeof middleware_insertion_facade_default2 === "function") {
  WRAPPED_ENTRY2 = wrapWorkerEntrypoint2(middleware_insertion_facade_default2);
}
var middleware_loader_entry_default2 = WRAPPED_ENTRY2;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__2 as __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default2 as default
};
//# sourceMappingURL=functionsWorker-0.9320212021934375.js.map

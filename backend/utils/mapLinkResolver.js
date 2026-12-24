import dns from 'node:dns/promises';
import net from 'node:net';

function isPrivateOrLocalIp(ip) {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (clean === '::1' || clean === '::' || clean === 'localhost') return true;
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

// Only these provider origins may receive a request. Never fetch a pasted arbitrary URL.
const providers = new Set([
  'maps.app.goo.gl', 'goo.gl', 'g.page', 'maps.google.com', 'google.com', 'www.google.com',
  'maps.google.co.in', 'www.google.co.in', 'google.co.in', 'consent.google.com',
  'maps.apple.com', 'maps.apple',
  'share.google', 'waze.com', 'www.waze.com', 'ul.waze.com',
]);

function mapUrl(value, base) {
  const url = new URL(value, base);
  if (!providers.has(url.hostname) || url.username || url.password || url.port ||
      !['http:', 'https:'].includes(url.protocol)) throw new TypeError('Unsupported map link');
  url.protocol = 'https:';
  return url;
}

async function checkHost(hostname) {
  let records;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch (error) {
    // A managed HTTPS proxy can have working remote DNS but no local resolver.
    // Validate only the allowlisted provider hostname, never send the user's URL.
    if (error.code !== 'EAI_AGAIN' || process.env.NODE_USE_ENV_PROXY !== '1' ||
        !(process.env.HTTPS_PROXY || process.env.https_proxy)) throw error;
    const response = await fetch('https://dns.google/resolve?type=A&name=' + encodeURIComponent(hostname), {
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw error;
    const { Answer = [] } = await response.json();
    records = Answer.filter(item => item.type === 1).map(item => ({ address: item.data }));
  }
  if (!records.length || records.some(({ address }) => isPrivateOrLocalIp(address))) {
    throw new Error('Invalid map host');
  }
}

function pin(lat, lng) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude } : null;
}

function decode(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

function pair(value) {
  const match = decode(value || '').trim().match(/^(?:loc:)?([+-]?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)([+-]?\d+(?:\.\d+)?)(?:\s*\([^)]*\))?$/i);
  return match ? pin(match[1], match[2]) : null;
}

function explicitPin(url) {
  const params = url.searchParams;
  const path = decode(url.pathname);
  for (const key of ['destination', 'daddr']) {
    if (params.has(key)) return pair(params.get(key));
  }
  if (path.includes('/maps/dir/')) {
    const destination = path.split('/maps/dir/')[1].split(/\/@|\/data=/)[0].replace(/\/$/, '').split('/').pop();
    return pair(destination);
  }
  const marker = decode(url.href).match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (marker) return pin(marker[1], marker[2]);
  for (const key of ['coordinate', 'q', 'query', 'qll']) {
    const result = pair(params.get(key));
    if (result) return result;
  }
  if (url.hostname === 'maps.apple.com' || url.hostname === 'maps.apple' || url.hostname.endsWith('waze.com')) {
    return pair(params.get('ll'));
  }
  const place = path.match(/\/maps\/(?:place|search)\/([^/]+)/);
  return place ? pair(place[1].replace(/\+/g, ' ')) : null;
}

// Only use explicit place metadata. A camera center, nearby search result or town centroid
// may be kilometres from the property.
function metadataPin(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const metadata = new Map();
  for (const tag of tags) {
    const key = tag.match(/(?:property|itemprop|name)=["']([^"']+)["']/i)?.[1];
    const value = tag.match(/content=["']([^"']+)["']/i)?.[1];
    if (key && value) metadata.set(key.toLowerCase(), value.replace(/&amp;/g, '&'));
  }
  for (const prefix of ['place:location:', 'og:', '']) {
    const result = pair([metadata.get(prefix + 'latitude'), metadata.get(prefix + 'longitude')].join(','));
    if (result) return result;
  }
  const marker = decode(metadata.get('og:image') || '').match(/[?&]markers=(?:[^&]*\|)?(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:&|$)/);
  if (marker) return pin(marker[1], marker[2]);
  for (const tag of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const { geo } = JSON.parse(tag[1]);
      const result = geo && pair([geo.latitude, geo.longitude].join(','));
      if (result) return result;
    } catch { /* Ignore invalid metadata. */ }
  }
  const canonical = metadata.get('og:url');
  if (canonical) {
    try { return explicitPin(mapUrl(canonical)); } catch { return null; }
  }
  return null;
}

async function readPreview(response) {
  if (!response.body) return '';
  const decoder = new TextDecoder();
  let html = '';
  for await (const chunk of response.body) {
    html += decoder.decode(chunk, { stream: true });
    if (html.length >= 512000 || html.includes('</head>')) break;
  }
  return html;
}

export async function resolveSharedPin(input) {
  const text = input.trim();
  const direct = pair(text);
  if (direct) return direct;
  const link = text.match(/https?:\/\/[^\s"<>]+/i)?.[0] || text;
  let url;
  try { url = mapUrl((/^https?:/i.test(link) ? link : 'https://' + link).replace(/[.,;:)\]}>]+$/, '')); } catch { return null; }
  const signal = AbortSignal.timeout(15000);
  const seen = new Set();
  for (let hop = 0; hop < 7; hop++) {
    if (seen.has(url.href)) return null;
    seen.add(url.href);
    const result = explicitPin(url);
    if (result) return result;
    if (url.hostname === 'consent.google.com' || url.pathname === '/url') {
      const next = url.searchParams.get('continue') || url.searchParams.get('url') || url.searchParams.get('q');
      if (!next) return null;
      url = mapUrl(next);
      continue;
    }
    await checkHost(url.hostname);
    const response = await fetch(url.href, {
      redirect: 'manual', signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StayIn/1.0)', Accept: 'text/html' },
    });
    const location = response.headers.get('location');
    if (location && response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      url = mapUrl(location, url);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404 || response.status === 410) return null;
      throw new Error('Map service unavailable');
    }
    const html = await readPreview(response);
    const next = html.match(/<meta[^>]*http-equiv=["']?refresh["']?[^>]*?url=([^"'<>\s]+)/i)?.[1];
    if (!next) return metadataPin(html);
    url = mapUrl(next.replace(/&amp;/g, '&'), url);
  }
  return null;
}

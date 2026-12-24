/**
 * Geographic reverse geocoding utility with robust PIN code resolution.
 * At high zoom (zoom=18), OpenStreetMap Nominatim often does not return postal boundaries
 * for rural or sub-district areas in India. This utility uses a multi-tier fallback
 * (zoom=12 postal zone -> display_name regex -> India Post API) to ensure pincode is reliably autofilled.
 */

export async function fetchAddressFromCoords(lat, lng, options = {}) {
 const { detectedPlace = '' } = options;
 const fixedLat = Number(lat);
 const fixedLng = Number(lng);

 if (isNaN(fixedLat) || isNaN(fixedLng)) {
 return null;
 }

 try {
 // 1. High precision reverse geocode (street / landmark level)
 const res = await fetch(
 `https://nominatim.openstreetmap.org/reverse?format=json&lat=${fixedLat}&lon=${fixedLng}&zoom=18&addressdetails=1`,
 { headers: { 'User-Agent': 'StayIn-Property-Locator/1.0' } }
 );

 if (!res.ok) {
 throw new Error(`Nominatim request failed with status: ${res.status}`);
 }

 const data = await res.json();
 if (!data || !data.address) {
 return null;
 }

 const addr = data.address;

 // Build road / area representation without redundant repeated tokens
 const rawParts = [
 detectedPlace || addr.building || addr.amenity || addr.house_name || addr.shop || addr.tourism || '',
 addr.road || addr.pedestrian || addr.footway || addr.path || addr.street || '',
 addr.suburb || addr.neighbourhood || addr.residential || addr.colony || addr.sector || addr.hamlet || '',
 ].filter(Boolean);

 const roadParts = [];
 rawParts.forEach((part) => {
 const trimmed = part.trim();
 if (!trimmed) return;
 // Skip if this part is already substantially contained in previous parts
 if (roadParts.some((p) => p.toLowerCase().includes(trimmed.toLowerCase()))) return;
 roadParts.push(trimmed);
 });

 const road = roadParts.join(', ') || addr.road || addr.suburb || addr.neighbourhood || addr.village || data.display_name?.split(',')?.[0]?.trim() || '';
 const city = addr.city || addr.town || addr.city_district || addr.village || addr.county || '';
 const state = addr.state || '';
 const country = addr.country || 'India';

 // 2. Resolve PIN Code / Postal Code with multi-tier fallback
 let pincode = (addr.postcode || '').trim();

 // Check display_name for 6-digit Indian PIN code
 if (!pincode && data.display_name) {
 const match = data.display_name.match(/\b([1-9][0-9]{5})\b/);
 if (match) pincode = match[1];
 }

 // Fallback A: Nominatim zoom=12 (District / Taluka / Postal Zone level)
 if (!pincode) {
 for (const z of [12, 10]) {
 try {
 const zRes = await fetch(
 `https://nominatim.openstreetmap.org/reverse?format=json&lat=${fixedLat}&lon=${fixedLng}&zoom=${z}&addressdetails=1`,
 { headers: { 'User-Agent': 'StayIn-Property-Locator/1.0' } }
 );
 if (zRes.ok) {
 const zData = await zRes.json();
 if (zData?.address?.postcode) {
 pincode = zData.address.postcode.trim();
 break;
 }
 if (zData?.display_name) {
 const match = zData.display_name.match(/\b([1-9][0-9]{5})\b/);
 if (match) {
 pincode = match[1];
 break;
 }
 }
 }
 } catch {
 // ignore network timeout on secondary zoom
 }
 }
 }

 // Fallback B: India Post Pincode API if located in India
 if (!pincode && (addr.country_code === 'in' || country.toLowerCase() === 'india' || state)) {
 const candidatePlaces = [
 addr.village,
 addr.town,
 addr.county,
 addr.city_district,
 addr.suburb,
 addr.city,
 ].filter(Boolean);

 for (const place of candidatePlaces) {
 try {
 const postRes = await fetch(
 `https://api.postalpincode.in/postoffice/${encodeURIComponent(place)}`
 );
 if (postRes.ok) {
 const postData = await postRes.json();
 if (Array.isArray(postData) && postData[0]?.Status === 'Success' && postData[0]?.PostOffice?.length) {
 const foundPin = postData[0].PostOffice[0].Pincode;
 if (foundPin) {
 pincode = foundPin.trim();
 break;
 }
 }
 }
 } catch {
 // ignore secondary API failure
 }
 }
 }

 return {
 roadArea: road ? road.trim() : '',
 city: city ? city.trim() : '',
 state: state ? state.trim() : '',
 pincode: pincode ? pincode.trim() : '',
 country: country ? country.trim() : 'India',
 fullAddress: data.display_name || '',
 };
 } catch (err) {
 console.warn('Reverse geocode error:', err);
 return null;
 }
}

const CODE_ALPHABET = '23456789CFGHJMPQRVWX';
const ENCODING_BASE = 20;

function decodeOpenLocationCode(code) {
 let lat = -90;
 let lng = -180;
 let latRes = 20;
 let lngRes = 20;
 const clean = code.replace('+', '').toUpperCase();
 for (let i = 0; i < Math.min(clean.length, 10); i += 2) {
 const latDigit = CODE_ALPHABET.indexOf(clean[i]);
 const lngDigit = CODE_ALPHABET.indexOf(clean[i + 1]);
 if (latDigit === -1 || lngDigit === -1) break;
 lat += latDigit * latRes;
 lng += lngDigit * lngRes;
 latRes /= ENCODING_BASE;
 lngRes /= ENCODING_BASE;
 }
 return {
 latitude: lat + (latRes * ENCODING_BASE) / 2,
 longitude: lng + (lngRes * ENCODING_BASE) / 2,
 };
}

function recoverNearestPlusCode(shortCode, refLat, refLng) {
 const parts = shortCode.split('+');
 if (parts[0].length >= 8) {
 return decodeOpenLocationCode(shortCode);
 }
 let adjustedLat = Math.min(90, Math.max(-90, refLat)) + 90;
 let adjustedLng = Math.min(180, Math.max(-180, refLng)) + 180;
 let prefix = '';
 let latRes = 20;
 let lngRes = 20;
 for (let i = 0; i < 2; i++) {
 const latDigit = Math.floor(adjustedLat / latRes);
 const lngDigit = Math.floor(adjustedLng / lngRes);
 adjustedLat -= latDigit * latRes;
 adjustedLng -= lngDigit * lngRes;
 prefix += CODE_ALPHABET[latDigit] + CODE_ALPHABET[lngDigit];
 latRes /= ENCODING_BASE;
 lngRes /= ENCODING_BASE;
 }
 const fullCode = prefix + shortCode;
 return decodeOpenLocationCode(fullCode);
}

/**
 * Parses Google Maps URL with high precision:
 * Prioritizes the true PIN/Marker coordinates (!3d/!4d, Plus Code, query pin, direct place coords)
 * over the viewport/camera center (@lat,lng), preventing side-panel camera shift dislocation.
 */
/**
 * Formats a coordinate value to preserve Google Maps standard precision (6 decimal places),
 * ensuring trailing zeros are preserved (e.g. 29.374860 instead of 29.37486).
 */
export function formatCoordinate(val, minDecimals = 6) {
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  const parts = str.split('.');
  if (parts.length === 2) {
    if (parts[1].length < minDecimals) {
      return parts[0] + '.' + parts[1].padEnd(minDecimals, '0');
    }
    return str;
  }
  const num = Number(val);
  if (isNaN(num)) return str;
  return num.toFixed(minDecimals);
}

export function parseDMSCoordinates(str) {
  if (!str || typeof str !== 'string') return null;
  let decoded = str;
  try {
    decoded = decodeURIComponent(str).replace(/\+/g, ' ');
  } catch {
    /* ignore malformed URI */
  }

  // Match DMS patterns like: 29°22'29.4"N 79°31'39.9"E or 29° 22' 29.4" N, 79° 31' 39.9" E
  const dmsRegex = /(\d+(?:\.\d+)?)[°\s]+(?:(\d+(?:\.\d+)?)['′\s]+)?(?:(\d+(?:\.\d+)?)["″\s]+)?([NSEW])/gi;
  const matches = [...decoded.matchAll(dmsRegex)];
  if (matches.length === 2) {
    let lat = null;
    let lng = null;
    for (const m of matches) {
      const deg = parseFloat(m[1]) || 0;
      const min = parseFloat(m[2]) || 0;
      const sec = parseFloat(m[3]) || 0;
      if (min >= 60 || sec >= 60) return null;
      const dir = m[4].toUpperCase();
      const val = (deg + min / 60 + sec / 3600) * (dir === 'S' || dir === 'W' ? -1 : 1);
      if (dir === 'N' || dir === 'S') lat = val;
      if (dir === 'E' || dir === 'W') lng = val;
    }
    if (lat !== null && lng !== null) {
      return {
        latitude: Number(lat),
        longitude: Number(lng),
      };
    }
  }
  return null;
}

function coordinatePair(value) {
  if (!value) return null;
  const match = value.trim().match(/^(?:loc:)?([+-]?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)([+-]?\d+(?:\.\d+)?)(?:\s*\([^)]*\))?$/i);
  const coords = match ? { latitude: Number(match[1]), longitude: Number(match[2]) } : parseDMSCoordinates(value);
  return coords && Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180 ? coords : null;
}

// Parse explicit pins locally. Shared short links are expanded only by the backend.
export function parseGoogleMapsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const text = rawUrl.trim();
  const link = text.match(/(?:https?:\/\/|geo:|comgooglemaps:\/\/|maps:\/\/|waze:\/\/)[^\s"<>]+/i)?.[0];
  if (!link) {
    if (/^(?:maps\.apple|maps\.google|maps\.app\.goo\.gl|www\.google|www\.openstreetmap|www\.waze)\b/i.test(text)) {
      return parseGoogleMapsUrl('https://' + text);
    }
    return coordinatePair(text);
  }

  try {
    const url = new URL(link.replace(/[.,;:\]}>]+$/, ''));
    const params = url.searchParams;
    const path = decodeURIComponent(url.pathname);
    const host = url.hostname;
    const google = /^(?:(?:www|maps)\.)?google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(host) ||
      url.protocol === 'comgooglemaps:';
    const apple = host === 'maps.apple.com' || host === 'maps.apple' || url.protocol === 'maps:';
    const waze = /^(?:www\.|ul\.)?waze\.com$/.test(host) || url.protocol === 'waze:';

    if (url.protocol === 'geo:') {
      return coordinatePair(params.get('q') || path.split(';')[0]);
    }
    if (/^(?:www\.)?openstreetmap\.org$/.test(host)) {
      return coordinatePair([params.get('mlat'), params.get('mlon')].join(','));
    }
    if (waze) return coordinatePair(params.get('ll'));
    if (!apple && !google) return null;
    for (const key of ['destination', 'daddr']) {
      if (params.has(key)) return coordinatePair(params.get(key));
    }
    if (path.includes('/maps/dir/')) {
      const end = path.split('/maps/dir/')[1].split(/\/@|\/data=/)[0].replace(/\/$/, '').split('/').pop();
      return coordinatePair(end);
    }
    if (apple) {
      return coordinatePair(params.get('coordinate')) || coordinatePair(params.get('q')) ||
        coordinatePair(params.get('ll'));
    }
    const marker = decodeURIComponent(url.href).match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    const place = path.match(/\/maps\/(?:place|search)\/([^/]+)/)?.[1];
    if (marker) {
      const coords = coordinatePair(marker.slice(1).join(','));
      return coords && { ...coords, detectedPlace: place?.replace(/\+/g, ' ') || '' };
    }
    for (const value of [params.get('query'), params.get('q'), place?.replace(/\+/g, ' ')]) {
      const coords = coordinatePair(value);
      if (coords) return coords;
    }
    // A map center can disambiguate a short Plus Code, but is never itself a pin.
    const code = place?.match(/\b([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})\b/i)?.[1];
    const center = path.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (code && (center || code.indexOf('+') === 8)) {
      return recoverNearestPlusCode(code, Number(center?.[1]), Number(center?.[2]));
    }
  } catch { /* Malformed URL or incomplete percent encoding. */ }
  return null;
}

/**
 * Calculates great-circle distance between two coordinate pairs in kilometers using the Haversine formula.
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's mean radius in km
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 9999;

  const dLat = ((nLat2 - nLat1) * Math.PI) / 180;
  const dLon = ((nLon2 - nLon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((nLat1 * Math.PI) / 180) *
      Math.cos((nLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Resolves [latitude, longitude] from any stay document format with multi-layer fallback.
 */
export function resolveStayCoordinates(stay) {
  if (!stay) return [29.3803, 79.4636];

  // 1. GeoJSON [lon, lat]
  if (
    stay?.locationGeo?.coordinates &&
    Array.isArray(stay.locationGeo.coordinates) &&
    stay.locationGeo.coordinates.length === 2
  ) {
    const [lon, lat] = stay.locationGeo.coordinates;
    const nLat = parseFloat(lat);
    const nLon = parseFloat(lon);
    if (!isNaN(nLat) && !isNaN(nLon) && Math.abs(nLat) > 1 && Math.abs(nLon) > 1) {
      return [nLat, nLon];
    }
  }

  // 2. Direct lat / lon properties
  const rawLat = parseFloat(stay.latitude ?? stay.lat);
  const rawLon = parseFloat(stay.longitude ?? stay.lon ?? stay.lng);
  if (!isNaN(rawLat) && !isNaN(rawLon) && Math.abs(rawLat) > 1 && Math.abs(rawLon) > 1) {
    return [rawLat, rawLon];
  }

  // 3. Fallback dictionary for popular Uttarakhand / Indian cities
  const CITY_COORDS = {
    nainital: [29.3803, 79.4636],
    bhimtal: [29.35, 79.5667],
    bhowali: [29.3833, 79.5167],
    haldwani: [29.2183, 79.513],
    mukteshwar: [29.4722, 79.6472],
    almora: [29.5971, 79.6591],
    ranikhet: [29.6433, 79.4322],
    dehradun: [30.3165, 78.0322],
    mussoorie: [30.4598, 78.0644],
    rishikesh: [30.0869, 78.2676],
    haridwar: [29.9457, 78.1642],
    delhi: [28.6139, 77.209],
  };

  const textToSearch = `${stay.location || ''} ${stay.city || ''} ${stay.address || ''} ${stay.title || ''}`.toLowerCase();
  for (const [key, coords] of Object.entries(CITY_COORDS)) {
    if (textToSearch.includes(key)) {
      return [coords[0], coords[1]];
    }
  }

  // Deterministic seed fallback based on stay id
  const stayId = String(stay._id || '0');
  const hash = stayId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return [29.35 + (hash % 15) * 0.015, 79.48 + (hash % 15) * 0.015];
}

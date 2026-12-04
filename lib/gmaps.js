// Parse a (long) Google Maps URL into { name, lat, lng, id }.
export function parseGoogleMapsUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  const s = decodeURIComponent(u.pathname + u.search + u.hash);
  let name = null, lat = null, lng = null, id = null;

  const place = u.pathname.match(/\/maps\/place\/([^/]+)/);
  if (place) name = decodeURIComponent(place[1].replace(/\+/g, " "));

  // Exact place coordinates (!3dLAT!4dLNG) beat the viewport (@lat,lng)
  const exact = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  const view = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  const q = u.searchParams.get("q") || u.searchParams.get("query") || u.searchParams.get("ll") || "";
  const qll = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  const m = exact || qll || view;
  if (m) { lat = +m[1]; lng = +m[2]; }
  if (!name && q && !qll) name = q.replace(/\+/g, " ");

  const fid = s.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i);
  if (fid) id = "g-" + fid[1];
  else if (u.searchParams.get("cid")) id = "cid-" + u.searchParams.get("cid");

  // "Kingdom Centre, Al Olaya, Riyadh 12214" → "Kingdom Centre"
  let address = "";
  if (name) { const parts = name.replace(/\s+/g, " ").trim().split(/[,،]\s*/); name = parts[0]; address = parts.slice(1).join(", "); }
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { name, address, lat: null, lng: null, id };
  if (!id) id = "n-" + slug(name || "place") + "-" + lat.toFixed(4) + "-" + lng.toFixed(4);
  return { name, address, lat, lng, id };
}

export const slug = (x) => x.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "place";

export const isGoogleHost = (h) =>
  /(^|\.)google\.(com|[a-z]{2})(\.[a-z]{2})?$/i.test(h) || /(^|\.)goo\.gl$/i.test(h);

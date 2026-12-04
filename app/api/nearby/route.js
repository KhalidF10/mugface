// Restaurants within ~250 m of a point, from OpenStreetMap (Overpass). Server-side to avoid CORS.
const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const AMENITY = "restaurant|cafe|fast_food|ice_cream|food_court";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const la = +sp.get("lat"), lo = +sp.get("lng");
  if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180)
    return Response.json({ error: "bad_point" }, { status: 400 });
  const q = `[out:json][timeout:12];(node(around:250,${la},${lo})[amenity~"${AMENITY}"][name];way(around:250,${la},${lo})[amenity~"${AMENITY}"][name];);out center 40;`;
  for (const url of MIRRORS) {
    try {
      const r = await fetch(url, {
        method: "POST", body: "data=" + encodeURIComponent(q),
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "MugFace/1.0 (mugface.vercel.app)" },
        signal: AbortSignal.timeout(9000),
      });
      if (!r.ok) continue;
      const j = await r.json();
      const places = (j.elements || []).map((e) => {
        const t = e.tags || {};
        return { id: "osm-" + e.type[0].toUpperCase() + e.id, name: t["name:en"] || t.name,
          lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon,
          address: [t["addr:street"], t["addr:city"]].filter(Boolean).join(", ") };
      }).filter((p) => p.name && p.lat != null);
      return Response.json({ places });
    } catch {}
  }
  return Response.json({ error: "unavailable" }, { status: 502 });
}

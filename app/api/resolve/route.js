import { parseGoogleMapsUrl, isGoogleHost } from "../../../lib/gmaps";

// Follows a shared Google Maps link (e.g. maps.app.goo.gl/...) to the full URL
// and returns the place name and coordinates. Only Google hosts are followed.
export async function GET(req) {
  const input = new URL(req.url).searchParams.get("url") || "";
  let url;
  try { url = new URL(input); } catch { return Response.json({ error: "bad_url" }, { status: 400 }); }

  for (let hop = 0; hop < 6; hop++) {
    if (url.protocol !== "https:" || !isGoogleHost(url.hostname))
      return Response.json({ error: "not_google" }, { status: 400 });
    const hit = parseGoogleMapsUrl(url.href);
    if (hit && hit.lat != null) return Response.json(hit);

    let res;
    try {
      res = await fetch(url.href, {
        redirect: "manual",
        headers: { "user-agent": "Mozilla/5.0 (compatible; MugFace/1.0)", "accept-language": "en" },
        signal: AbortSignal.timeout(6000),
      });
    } catch { return Response.json({ error: "fetch_failed" }, { status: 502 }); }

    const loc = res.headers.get("location");
    if (loc) { url = new URL(loc, url); continue; }

    // Some pages carry the final URL in the HTML instead of a redirect.
    const html = (await res.text()).slice(0, 400000);
    const m = html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/place\/[^"'\\\s<>]+/);
    if (m) {
      const p = parseGoogleMapsUrl(m[0].replace(/\\u003d/g, "=").replace(/\\u0026/g, "&"));
      if (p && p.lat != null) return Response.json(p);
    }
    break;
  }
  const last = parseGoogleMapsUrl(url.href);
  return Response.json(last && last.name ? last : { error: "no_place" }, { status: last?.lat != null ? 200 : 422 });
}

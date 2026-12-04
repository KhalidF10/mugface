"use client";

import { useEffect, useRef } from "react";

// Vector map: MapLibre GL + OpenFreeMap (OpenStreetMap data). Free, no API key.
// The base style is recoloured to Mug Face's palette.
const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const PALETTE = {
  light: { bg: "#d9ceb8", water: "#b7cccc", green: "#c4cc9c", building: "#d0c5ae", minor: "#f3ecdf", major: "#f7f1e6",
    motor: "#d9ab8f", casing: "#c4b79c", rail: "#bdb09a", text: "#4a4334", halo: "#e9e1d0", border: "#a99b80" },
  dark: { bg: "#1c1915", water: "#16242a", green: "#232a1b", building: "#24201b", minor: "#332e27", major: "#3e3830",
    motor: "#5a3a2c", casing: "#13110e", rail: "#2e2a24", text: "#b3a993", halo: "#1c1915", border: "#4a4237" },
};

function recolor(map, c) {
  const set = (id, prop, val) => { try { map.setPaintProperty(id, prop, val); } catch {} };
  for (const l of map.getStyle().layers) {
    const id = l.id;
    if (l.type === "background") set(id, "background-color", c.bg);
    else if (l.type === "fill") {
      if (/water/.test(id)) set(id, "fill-color", c.water);
      else if (/park|wood|grass|landcover|landuse/.test(id)) set(id, "fill-color", c.green);
      else if (/building/.test(id)) set(id, "fill-color", c.building);
      else if (/aeroway|pier/.test(id)) set(id, "fill-color", c.minor);
    } else if (l.type === "line") {
      if (/water/.test(id)) set(id, "line-color", c.water);
      else if (/casing/.test(id)) set(id, "line-color", c.casing);
      else if (/motorway/.test(id)) set(id, "line-color", c.motor);
      else if (/major|trunk|primary/.test(id)) set(id, "line-color", c.major);
      else if (/rail/.test(id)) set(id, "line-color", c.rail);
      else if (/boundary/.test(id)) set(id, "line-color", c.border);
      else if (/highway|road|path|minor|aeroway/.test(id)) set(id, "line-color", c.minor);
    } else if (l.type === "symbol") {
      set(id, "text-color", c.text); set(id, "text-halo-color", c.halo);
    }
  }
}

export default function MapView({ pins, onPinClick, flyTo, dark }) {
  const box = useRef(null);
  const map = useRef(null);
  const lib = useRef(null);
  const markers = useRef([]);
  const click = useRef(onPinClick);
  const theme = useRef(dark ? "dark" : "light");
  const pinsRef = useRef(pins);
  click.current = onPinClick;
  pinsRef.current = pins;

  useEffect(() => {
    let dead = false;
    import("maplibre-gl").then((mod) => {
      if (dead || map.current) return;
      lib.current = mod.default || mod;
      // The bundler can't package MapLibre's worker; it's copied to /public at build time.
      try { lib.current.setWorkerUrl("/maplibre-gl-worker.mjs"); } catch {}
      const m = new lib.current.Map({
        container: box.current, style: STYLE[theme.current], center: [46.6753, 24.7136], zoom: 10.5,
        attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
      });
      m.touchZoomRotate.disableRotation();
      m.on("style.load", () => recolor(m, PALETTE[theme.current]));
      m.on("moveend", draw);
      map.current = m;
      draw();
    });
    return () => { dead = true; markers.current.forEach((k) => k.remove()); map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const t = dark ? "dark" : "light";
    if (t === theme.current) return;
    theme.current = t;
    map.current?.setStyle(STYLE[t]);
  }, [dark]);

  // Face pins, grouped when they'd overlap on screen (48 px), regrouped after every move.
  function draw() {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((k) => k.remove());
    const groups = [];
    for (const p of pinsRef.current) {
      const pt = m.project([p.lng, p.lat]);
      const g = groups.find((g) => Math.hypot(g.x - pt.x, g.y - pt.y) < 48);
      if (g) g.items.push(p); else groups.push({ x: pt.x, y: pt.y, items: [p] });
    }
    markers.current = groups.map((g) => {
      const top = [...g.items].sort((a, b) => (b.n || 0) - (a.n || 0))[0];
      const el = document.createElement("button");
      el.className = "pin" + (g.items.length > 1 ? " cluster" : "");
      el.style.borderColor = g.items.length > 1 ? "var(--ink)" : top.color;
      el.style.setProperty("--pc", g.items.length > 1 ? "var(--ink)" : top.color);
      if (top.face) el.style.backgroundImage = `url("${top.face}")`;
      else if (top.initial) { el.classList.add("ini"); el.textContent = top.initial; }
      el.setAttribute("aria-label", g.items.length > 1 ? g.items.length + " places" : top.name);
      const label = g.items.length > 1 ? String(g.items.length) : top.badge;
      if (label) { const b = document.createElement("b"); b.textContent = label; el.appendChild(b); }
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (g.items.length === 1 || m.getZoom() >= 17.5) return click.current(top.id);
        const lngs = g.items.map((p) => p.lng), lats = g.items.map((p) => p.lat);
        m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
          { padding: 90, maxZoom: 18, duration: 700 });
      });
      const ll = g.items.length > 1
        ? [g.items.reduce((s, p) => s + p.lng, 0) / g.items.length, g.items.reduce((s, p) => s + p.lat, 0) / g.items.length]
        : [top.lng, top.lat];
      return new lib.current.Marker({ element: el }).setLngLat(ll).addTo(m);
    });
  }
  useEffect(draw, [pins]);

  useEffect(() => {
    if (flyTo && map.current) map.current.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: flyTo.zoom || 15.5, speed: 1.4 });
  }, [flyTo]);

  return <div ref={box} className="map" />;
}

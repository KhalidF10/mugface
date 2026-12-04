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

  function draw() {
    if (!map.current) return;
    markers.current.forEach((k) => k.remove());
    markers.current = pinsRef.current.map((p) => {
      const el = document.createElement("button");
      el.className = "pin";
      el.style.borderColor = p.color;
      el.style.setProperty("--pc", p.color);
      el.setAttribute("aria-label", p.name);
      if (p.badge) { const b = document.createElement("b"); b.textContent = p.badge; el.appendChild(b); }
      el.addEventListener("click", (e) => { e.stopPropagation(); click.current(p.id); });
      return new lib.current.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map.current);
    });
  }
  useEffect(draw, [pins]);

  useEffect(() => {
    if (flyTo && map.current) map.current.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: flyTo.zoom || 15.5, speed: 1.4 });
  }, [flyTo]);

  return <div ref={box} className="map" />;
}

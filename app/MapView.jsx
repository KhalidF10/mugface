"use client";

import { useEffect, useRef } from "react";

// Vector map: MapLibre GL + OpenFreeMap (OpenStreetMap data). Free, no API key.
// The base style is recoloured to Mug Face's palette.
const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const PALETTE = {
  light: { bg: "#dcd2be", water: "#c6d2cf", green: "#d2d1b3", building: "#d4cab5", minor: "#efe8da", major: "#f4eee2",
    motor: "#dcb7a1", casing: "#c9bda5", rail: "#c4b8a1", text: "#5f5848", halo: "#e6decd", border: "#b5a990" },
  dark: { bg: "#1c1915", water: "#19211f", green: "#1f2119", building: "#221f1a", minor: "#2e2a24", major: "#38332c",
    motor: "#4e3429", casing: "#13110e", rail: "#2e2a24", text: "#a49b8a", halo: "#1c1915", border: "#3e3830" },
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

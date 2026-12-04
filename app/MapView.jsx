"use client";

import { useEffect, useRef } from "react";

// Main engine: MapLibre GL vector map (OpenFreeMap, OpenStreetMap data), recoloured to Mug Face's palette.
// Fallback: if WebGL is missing or the vector map's style hasn't loaded within 15 s (older phones,
// in-app browsers, blocked networks), switch to Leaflet with a label-free Esri base map. Both free, no key.
const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const PALETTE = {
  light: { bg: "#d9ceb8", water: "#b7cccc", green: "#c4cc9c", building: "#d0c5ae", minor: "#f3ecdf", major: "#f7f1e6",
    motor: "#d9ab8f", casing: "#c4b79c", rail: "#bdb09a", text: "#4a4334", halo: "#e9e1d0", border: "#a99b80" },
  dark: { bg: "#1c1915", water: "#16242a", green: "#232a1b", building: "#24201b", minor: "#332e27", major: "#3e3830",
    motor: "#5a3a2c", casing: "#13110e", rail: "#2e2a24", text: "#b3a993", halo: "#1c1915", border: "#4a4237" },
};
const CENTER = { lat: 24.7136, lng: 46.6753 };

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
      // English-only labels: English name, else the Latin transliteration (never the Arabic script).
      try {
        const tf = map.getLayoutProperty(id, "text-field");
        if (tf && JSON.stringify(tf).includes("name"))
          map.setLayoutProperty(id, "text-field", ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ""]);
      } catch {}
    }
  }
}

const hasWebGL = () => {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
};

export default function MapView({ pins, onPinClick, flyTo, dark }) {
  const box = useRef(null);
  const eng = useRef(null); // { kind: "gl" | "leaflet", map, lib, tiles?, ready }
  const markers = useRef([]);
  const click = useRef(onPinClick);
  const pinsRef = useRef(pins);
  const darkRef = useRef(dark);
  click.current = onPinClick;
  pinsRef.current = pins;

  const project = (lat, lng) => {
    const e = eng.current;
    return e.kind === "gl" ? e.map.project([lng, lat]) : e.map.latLngToContainerPoint([lat, lng]);
  };
  const fit = (lats, lngs) => {
    const e = eng.current, s = Math.min(...lats), w = Math.min(...lngs), n = Math.max(...lats), ea = Math.max(...lngs);
    if (e.kind === "gl") e.map.fitBounds([[w, s], [ea, n]], { padding: 90, maxZoom: 18, duration: 700 });
    else e.map.fitBounds([[s, w], [n, ea]], { padding: [90, 90], maxZoom: 18 });
  };
  const addMarker = (el, lat, lng) => {
    const e = eng.current;
    if (e.kind === "gl") return new e.lib.Marker({ element: el }).setLngLat([lng, lat]).addTo(e.map);
    return e.lib.marker([lat, lng], { icon: e.lib.divIcon({ html: el, className: "pinwrap", iconSize: [50, 50], iconAnchor: [25, 25] }) }).addTo(e.map);
  };

  // Face pins, grouped when they'd overlap on screen (58 px), regrouped after every move.
  function draw() {
    if (!eng.current?.ready) return;
    markers.current.forEach((k) => k.remove());
    const groups = [];
    for (const p of pinsRef.current) {
      const pt = project(p.lat, p.lng);
      const g = groups.find((g) => Math.hypot(g.x - pt.x, g.y - pt.y) < 58);
      if (g) g.items.push(p); else groups.push({ x: pt.x, y: pt.y, items: [p] });
    }
    markers.current = groups.map((g) => {
      const many = g.items.length > 1;
      const top = [...g.items].sort((a, b) => (b.n || 0) - (a.n || 0))[0];
      const el = document.createElement("button");
      el.className = "pin" + (many ? " cluster" : "");
      el.style.borderColor = many ? "var(--ink)" : top.color;
      el.style.setProperty("--pc", many ? "var(--ink)" : top.color);
      el.setAttribute("aria-label", many ? g.items.length + " places" : top.name);
      const label = many ? String(g.items.length) : top.badge;
      if (label) { const b = document.createElement("b"); b.textContent = label; el.appendChild(b); }
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!many || eng.current.map.getZoom() >= 17.5) return click.current(top.id);
        fit(g.items.map((p) => p.lat), g.items.map((p) => p.lng));
      });
      const lat = many ? g.items.reduce((s, p) => s + p.lat, 0) / g.items.length : top.lat;
      const lng = many ? g.items.reduce((s, p) => s + p.lng, 0) / g.items.length : top.lng;
      return addMarker(el, lat, lng);
    });
  }

  function startLeaflet(view) {
    import("leaflet").then((mod) => {
      if (!box.current) return;
      const L = mod.default || mod;
      const map = L.map(box.current, { zoomControl: false }).setView([view.lat, view.lng], Math.round(view.zoom));
      // Esri light-grey base: no text labels at all (raster maps here can't be switched to English), no key.
      const tiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 16, className: "tiles-clay" + (darkRef.current ? " tiles-dark" : ""),
        attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
      }).addTo(map);
      eng.current = { kind: "leaflet", map, lib: L, tiles, ready: true };
      map.on("moveend", draw);
      draw();
    });
  }

  useEffect(() => {
    let dead = false, timer;
    const view = { ...CENTER, zoom: 10.5 };
    const fallback = () => {
      if (dead || eng.current?.kind === "leaflet") return;
      clearTimeout(timer);
      const m = eng.current?.map;
      if (m) { try { const c = m.getCenter(); view.lat = c.lat; view.lng = c.lng; view.zoom = m.getZoom(); m.remove(); } catch {} }
      markers.current = []; eng.current = null;
      if (box.current) box.current.innerHTML = "";
      startLeaflet(view);
    };
    const forceLite = new URLSearchParams(location.search).get("map") === "lite"; // ?map=lite tests the fallback
    if (forceLite || !hasWebGL()) { fallback(); return () => { dead = true; }; }
    import("maplibre-gl").then((mod) => {
      if (dead) return;
      const lib = mod.default || mod;
      let m;
      try {
        m = new lib.Map({
          container: box.current, style: STYLE[darkRef.current ? "dark" : "light"], center: [CENTER.lng, CENTER.lat], zoom: 10.5,
          attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
        });
      } catch { return fallback(); }
      m.touchZoomRotate.disableRotation();
      eng.current = { kind: "gl", map: m, lib, ready: false };
      // The style loading proves the vector map works here, so stop the fallback timer then
      // (waiting for every tile, as "load" does, can take longer than the timer on mobile data).
      m.on("style.load", () => { clearTimeout(timer); recolor(m, PALETTE[darkRef.current ? "dark" : "light"]); });
      m.on("load", () => { clearTimeout(timer); recolor(m, PALETTE[darkRef.current ? "dark" : "light"]); eng.current.ready = true; draw(); });
      // Safety net: re-apply colours whenever a style finishes loading (some loads skip style.load timing).
      m.on("idle", () => { if (m.__painted !== m.getStyle()?.name + darkRef.current) { recolor(m, PALETTE[darkRef.current ? "dark" : "light"]); m.__painted = m.getStyle()?.name + darkRef.current; } });
      m.on("moveend", draw);
      m.on("resize", draw);
      timer = setTimeout(() => { if (!eng.current?.ready) fallback(); }, 15000);
    }).catch(fallback);
    return () => {
      dead = true; clearTimeout(timer);
      markers.current.forEach((k) => k.remove());
      try { eng.current?.map.remove(); } catch {}
      eng.current = null;
    };
  }, []);

  useEffect(() => {
    darkRef.current = dark;
    const e = eng.current;
    if (!e) return;
    if (e.kind === "gl") e.map.setStyle(STYLE[dark ? "dark" : "light"]);
    else e.tiles?.getContainer()?.classList.toggle("tiles-dark", !!dark);
  }, [dark]);

  useEffect(draw, [pins]);

  useEffect(() => {
    const e = eng.current;
    if (!flyTo || !e) return;
    if (e.kind === "gl") e.map.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: flyTo.zoom || 15.5, speed: 1.4 });
    else e.map.flyTo([flyTo.lat, flyTo.lng], Math.round(flyTo.zoom || 15), { duration: 0.8 });
  }, [flyTo]);

  return <div ref={box} className="map" />;
}

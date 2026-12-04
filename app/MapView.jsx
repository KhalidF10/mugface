"use client";

import { useEffect, useRef } from "react";

// Free worldwide map: Leaflet + CARTO basemap (OpenStreetMap data). No API key.
export default function MapView({ pins, onPinClick, flyTo, dark }) {
  const box = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const tiles = useRef(null);
  const L = useRef(null);
  const click = useRef(onPinClick);
  click.current = onPinClick;

  useEffect(() => {
    let dead = false;
    import("leaflet").then((mod) => {
      if (dead || map.current) return;
      L.current = mod.default || mod;
      map.current = L.current.map(box.current, { zoomControl: false, attributionControl: true })
        .setView([24.7136, 46.6753], 11);
      layer.current = L.current.layerGroup().addTo(map.current);
      draw();
      setTiles();
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
  }, []);

  function setTiles() {
    if (!map.current) return;
    tiles.current?.remove();
    const style = dark ? "dark_all" : "rastertiles/voyager";
    tiles.current = L.current.tileLayer(`https://{s}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png`, {
      subdomains: "abcd", maxZoom: 20,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map.current);
  }
  useEffect(setTiles, [dark]);

  function draw() {
    if (!layer.current) return;
    layer.current.clearLayers();
    for (const p of pins) {
      const html = `<div class="pin" style="border-color:${p.color}">${p.badge ? `<b>${p.badge}</b>` : ""}</div>`;
      L.current.marker([p.lat, p.lng], {
        icon: L.current.divIcon({ html, className: "pinwrap", iconSize: [44, 44], iconAnchor: [22, 22] }),
        title: p.name, keyboard: true,
      }).on("click", () => click.current(p.id)).addTo(layer.current);
    }
  }
  useEffect(draw, [pins]);

  useEffect(() => {
    if (flyTo && map.current) map.current.flyTo([flyTo.lat, flyTo.lng], flyTo.zoom || 16, { duration: 0.8 });
  }, [flyTo]);

  return <div ref={box} className="map" />;
}

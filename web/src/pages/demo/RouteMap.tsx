import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** A still map of one walk: the route in signal orange, its start and its finish. */
export function RouteMap({ points }: { points: [number, number][] }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, {
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
    });
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
    const line = L.polyline(points, { color: "#ff4a1c", weight: 4, lineJoin: "round" }).addTo(map);
    L.circleMarker(points[0]!, { radius: 5, color: "#ffffff", weight: 2, fillColor: "#1f9d55", fillOpacity: 1 }).addTo(map);
    L.circleMarker(points[points.length - 1]!, { radius: 5, color: "#ffffff", weight: 2, fillColor: "#0e0e0e", fillOpacity: 1 }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [18, 18] });
    return () => {
      map.remove();
    };
  }, [points]);

  return <div ref={el} className="route-map" role="img" aria-label="Map of the walk" />;
}

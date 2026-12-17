import maplibregl, { type LayerSpecification, type StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

/**
 * A walk's map, drawn in OATH's own palette from OpenFreeMap's vector tiles (no key), with the
 * route glowing in signal orange and a marker at every kilometer. Each map is drawn once into an
 * image and its WebGL context let go, so a feed of many walks stays light.
 */
type Theme = "dark" | "light";

const SIGNAL = "#ff4a1c";
const START = "#3ccf7a";
type Colors = Record<"bg" | "water" | "park" | "building" | "minor" | "major" | "label" | "halo" | "casing" | "ink", string>;
const PALETTE: Record<Theme, Colors> = {
  dark: {
    bg: "#151515",
    water: "#0e1c26",
    park: "#17241b",
    building: "#1c1c1c",
    minor: "#272727",
    major: "#363636",
    label: "#777777",
    halo: "#151515",
    casing: "#000000",
    ink: "#f1f0ed",
  },
  light: {
    bg: "#efeee9",
    water: "#c7d7df",
    park: "#dbe5d2",
    building: "#e2e1db",
    minor: "#ffffff",
    major: "#ffffff",
    label: "#8a8a8a",
    halo: "#efeee9",
    casing: "#ffffff",
    ink: "#0e0e0e",
  },
};

function road(id: string, classes: string[], color: string, at12: number, at18: number): LayerSpecification {
  return {
    id,
    type: "line",
    source: "omt",
    "source-layer": "transportation",
    filter: ["match", ["get", "class"], classes, true, false],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 12, at12, 18, at18] },
  };
}

function baseStyle(theme: Theme): StyleSpecification {
  const c = PALETTE[theme];
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": c.bg } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": c.park } },
      {
        id: "green",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: ["match", ["get", "class"], ["wood", "grass"], true, false],
        paint: { "fill-color": c.park },
      },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": c.water } },
      { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 13, paint: { "fill-color": c.building } },
      road("path", ["path"], c.minor, 0.4, 2),
      road("minor", ["minor", "service", "track"], c.minor, 0.8, 6),
      road("major", ["primary", "secondary", "tertiary", "trunk", "motorway"], c.major, 1.4, 10),
      {
        id: "places",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        filter: ["match", ["get", "class"], ["suburb", "neighbourhood", "quarter"], true, false],
        layout: {
          "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": 10,
          "text-transform": "uppercase",
          "text-letter-spacing": 0.14,
        },
        paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.2 },
      },
    ],
  };
}

function meters(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** Where each full kilometer falls along the route, as [lng, lat]. */
function kilometers(points: [number, number][]): [number, number][] {
  const marks: [number, number][] = [];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const step = meters(points[i - 1]!, points[i]!);
    while (walked + step >= (marks.length + 1) * 1000) {
      const t = ((marks.length + 1) * 1000 - walked) / step;
      const [lat0, lng0] = points[i - 1]!;
      const [lat1, lng1] = points[i]!;
      marks.push([lng0 + (lng1 - lng0) * t, lat0 + (lat1 - lat0) * t]);
    }
    walked += step;
  }
  return marks;
}

function addRoute(map: maplibregl.Map, points: [number, number][], theme: Theme) {
  const c = PALETTE[theme];
  const line = points.map(([lat, lng]) => [lng, lat]);
  const kms = kilometers(points);
  map.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } } });
  map.addSource("ends", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { end: "finish" }, geometry: { type: "Point", coordinates: line[line.length - 1]! } },
        { type: "Feature", properties: { end: "start" }, geometry: { type: "Point", coordinates: line[0]! } },
      ],
    },
  });
  map.addSource("kms", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: kms.map((coordinates, i) => ({ type: "Feature", properties: { n: String(i + 1) }, geometry: { type: "Point", coordinates } })),
    },
  });
  const round = { "line-cap": "round", "line-join": "round" } as const;
  map.addLayer({ id: "glow", type: "line", source: "route", layout: round, paint: { "line-color": SIGNAL, "line-width": 14, "line-blur": 10, "line-opacity": 0.45 } });
  map.addLayer({ id: "casing", type: "line", source: "route", layout: round, paint: { "line-color": c.casing, "line-width": 7, "line-opacity": 0.7 } });
  map.addLayer({ id: "line", type: "line", source: "route", layout: round, paint: { "line-color": SIGNAL, "line-width": 4 } });
  map.addLayer({
    id: "km",
    type: "circle",
    source: "kms",
    paint: { "circle-radius": 8, "circle-color": c.bg, "circle-stroke-color": SIGNAL, "circle-stroke-width": 2 },
  });
  map.addLayer({
    id: "km-label",
    type: "symbol",
    source: "kms",
    layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 9, "text-allow-overlap": true },
    paint: { "text-color": c.ink },
  });
  map.addLayer({
    id: "ends",
    type: "circle",
    source: "ends",
    paint: {
      "circle-radius": 6,
      "circle-color": ["match", ["get", "end"], "start", START, c.ink],
      "circle-stroke-color": c.bg,
      "circle-stroke-width": 2.5,
    },
  });
}

/** Draws one map off-screen and returns it as an image. One at a time, to hold a single WebGL context. */
let queue: Promise<unknown> = Promise.resolve();
function snapshot(points: [number, number][], theme: Theme, width: number, height: number): Promise<string> {
  const run = queue.then(
    () =>
      new Promise<string>((resolve, reject) => {
        const box = document.createElement("div");
        Object.assign(box.style, { position: "fixed", left: "-10000px", top: "0", width: `${width}px`, height: `${height}px` });
        document.body.append(box);
        const bounds = new maplibregl.LngLatBounds();
        for (const [lat, lng] of points) bounds.extend([lng, lat]);
        const map = new maplibregl.Map({
          container: box,
          style: baseStyle(theme),
          bounds,
          fitBoundsOptions: { padding: 36, maxZoom: 16 },
          interactive: false,
          attributionControl: false,
          canvasContextAttributes: { preserveDrawingBuffer: true },
        });
        const done = (url: string | null) => {
          clearTimeout(timer);
          map.remove();
          box.remove();
          if (url) resolve(url);
          else reject(new Error("map timed out"));
        };
        const timer = setTimeout(() => done(null), 15_000);
        map.once("load", () => {
          addRoute(map, points, theme);
          map.once("idle", () => done(map.getCanvas().toDataURL("image/png")));
        });
      }),
  );
  queue = run.catch(() => undefined);
  return run;
}

const drawn = new Map<string, string>();

function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === "dark" || chosen === "light") return chosen;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The theme in use, following the system and the app's own switch (data-theme on <html>). */
function useTheme(): Theme {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    const update = () => setTheme(currentTheme());
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", update);
    const switched = new MutationObserver(update);
    switched.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      media.removeEventListener("change", update);
      switched.disconnect();
    };
  }, []);
  return theme;
}

/** The map of one walk, drawn when it scrolls near the screen, again when the theme changes. */
export function RouteMap({ points }: { points: [number, number][] }) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const theme = useTheme();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let alive = true;
    // Measured once the card is on screen and laid out; a box with no size waits for the next look.
    const draw = (): boolean => {
      const width = Math.round(el.clientWidth);
      const height = Math.round(el.clientHeight);
      if (!width || !height) return false;
      const key = `${theme}:${width}x${height}:${points.length}:${points[0]?.join()}`;
      const ready = drawn.get(key);
      if (ready) {
        setSrc(ready);
        return true;
      }
      snapshot(points, theme, width, height).then(
        (url) => {
          drawn.set(key, url);
          if (alive) setSrc(url);
        },
        () => undefined,
      );
      return true;
    };
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && draw()) seen.disconnect();
      },
      { rootMargin: "400px" },
    );
    seen.observe(el);
    return () => {
      alive = false;
      seen.disconnect();
    };
  }, [points, theme]);

  return (
    <div ref={box} className="route-map">
      {src && <img src={src} alt="Map of the walk" />}
      <span className="route-credit">© OpenMapTiles © OpenStreetMap</span>
    </div>
  );
}

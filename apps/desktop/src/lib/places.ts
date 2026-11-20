/** Indian states, union territories and their cities, bundled with the app (no API calls). */
export type City = [name: string, lat: number, lon: number];
export interface IndiaPlaces {
  source: string;
  states: { name: string; cities: City[] }[];
}

let loading: Promise<IndiaPlaces> | null = null;
/** Loaded on first use, then kept. About 160 KB. */
export const loadPlaces = () => (loading ??= import("@/data/india-places.json").then((m) => m.default as IndiaPlaces));

const rad = (d: number) => (d * Math.PI) / 180;
function km(a: [number, number], b: [number, number]) {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** The closest listed city to a point, done on this Mac. */
export function nearestCity(data: IndiaPlaces, lat: number, lon: number) {
  let best: { state: string; city: string; km: number } | null = null;
  for (const s of data.states) {
    for (const [name, la, lo] of s.cities) {
      const d = km([lat, lon], [la, lo]);
      if (!best || d < best.km) best = { state: s.name, city: name, km: d };
    }
  }
  return best;
}

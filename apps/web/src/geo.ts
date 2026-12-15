/**
 * Utilidades de geometría: superficie aproximada en el navegador e importación de KML/KMZ/GeoJSON.
 * La superficie que vale es la que calcula PostGIS al guardar; esta sirve para la vista previa.
 */
import { kml } from "@tmcw/togeojson";
import JSZip from "jszip";
import type { Feature, Geometry, MultiPolygon, Polygon, Position } from "geojson";
import type { PoligonoGeoJSON } from "@campolisto/shared";

const RADIO_TIERRA = 6378137;
const rad = (g: number) => (g * Math.PI) / 180;

/** Área de un anillo en m² (fórmula esférica, la misma idea que usa Turf). */
function areaAnillo(anillo: Position[]): number {
  const n = anillo.length;
  if (n < 3) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const inferior = anillo[i];
    const medio = anillo[(i + 1) % n];
    const superior = anillo[(i + 2) % n];
    total += (rad(superior[0]) - rad(inferior[0])) * Math.sin(rad(medio[1]));
  }
  return Math.abs((total * RADIO_TIERRA * RADIO_TIERRA) / 2);
}

function areaPoligono(anillos: Position[][]): number {
  if (!anillos.length) return 0;
  return Math.max(0, areaAnillo(anillos[0]) - anillos.slice(1).reduce((a, r) => a + areaAnillo(r), 0));
}

/** Superficie en hectáreas de un Polygon o MultiPolygon. */
export function hectareas(g: Polygon | MultiPolygon | PoligonoGeoJSON): number {
  const m2 = g.type === "Polygon" ? areaPoligono(g.coordinates) : g.coordinates.reduce((a, p) => a + areaPoligono(p), 0);
  return m2 / 10000;
}

/** Quita la altura (Z) y cierra los anillos: el servidor espera [lng, lat]. */
function limpiarAnillo(anillo: Position[]): Position[] {
  const r = anillo.map((p) => [Number(p[0]), Number(p[1])]);
  const [a, b] = [r[0], r[r.length - 1]];
  if (a && b && (a[0] !== b[0] || a[1] !== b[1])) r.push([a[0], a[1]]);
  return r;
}

export function normalizarPoligono(g: Polygon | MultiPolygon): PoligonoGeoJSON {
  if (g.type === "Polygon") {
    return { type: "Polygon", coordinates: g.coordinates.map(limpiarAnillo) } as PoligonoGeoJSON;
  }
  return { type: "MultiPolygon", coordinates: g.coordinates.map((p) => p.map(limpiarAnillo)) } as PoligonoGeoJSON;
}

/** Extrae los polígonos de una geometría (incluye las que vienen dentro de GeometryCollection). */
function poligonosDe(g: Geometry | null): (Polygon | MultiPolygon)[] {
  if (!g) return [];
  if (g.type === "Polygon" || g.type === "MultiPolygon") return [g];
  if (g.type === "GeometryCollection") return g.geometries.flatMap(poligonosDe);
  return [];
}

export interface LoteImportado {
  nombre: string;
  geometria: PoligonoGeoJSON;
  hectareas: number;
}

function nombreDe(f: Feature, i: number): string {
  const p = (f.properties ?? {}) as Record<string, unknown>;
  const candidato = p.name ?? p.Name ?? p.nombre ?? p.NOMBRE ?? p.lote ?? p.LOTE;
  return typeof candidato === "string" && candidato.trim() ? candidato.trim() : `Lote ${i + 1}`;
}

/** Lee un archivo .kml, .kmz, .geojson o .json y devuelve los lotes (polígonos) que contiene. */
export async function leerArchivoLotes(archivo: File): Promise<LoteImportado[]> {
  const nombre = archivo.name.toLowerCase();
  let features: Feature[];

  if (nombre.endsWith(".kmz")) {
    const zip = await JSZip.loadAsync(await archivo.arrayBuffer());
    const kmlArchivo = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith(".kml"));
    if (!kmlArchivo) throw new Error("El KMZ no contiene ningún archivo KML.");
    features = kmlADatos(await kmlArchivo.async("text"));
  } else if (nombre.endsWith(".kml")) {
    features = kmlADatos(await archivo.text());
  } else if (nombre.endsWith(".geojson") || nombre.endsWith(".json")) {
    const datos = JSON.parse(await archivo.text());
    features = datos.type === "FeatureCollection" ? datos.features : datos.type === "Feature" ? [datos] : [{ type: "Feature", properties: {}, geometry: datos }];
  } else {
    throw new Error("Formato no soportado. Usá KML, KMZ o GeoJSON.");
  }

  const lotes: LoteImportado[] = [];
  features.forEach((f, i) => {
    for (const g of poligonosDe(f.geometry)) {
      const geometria = normalizarPoligono(g);
      lotes.push({ nombre: nombreDe(f, i), geometria, hectareas: hectareas(geometria) });
    }
  });
  if (!lotes.length) throw new Error("El archivo no tiene polígonos (solo puntos o líneas).");
  return lotes;
}

function kmlADatos(texto: string): Feature[] {
  const doc = new DOMParser().parseFromString(texto, "text/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("El KML no se pudo leer (XML inválido).");
  return kml(doc).features as Feature[];
}

/** Recuadro [oeste, sur, este, norte] que contiene todas las geometrías. */
export function recuadro(geoms: PoligonoGeoJSON[]): [number, number, number, number] | null {
  let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const g of geoms) {
    const anillos = g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
    for (const anillo of anillos) for (const [x, y] of anillo) {
      o = Math.min(o, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
    }
  }
  return Number.isFinite(o) ? [o, s, e, n] : null;
}

export const formatoHa = (ha: number | null | undefined) =>
  ha == null ? "—" : `${ha.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ha`;

/**
 * Mapa de lotes con MapLibre. Muestra los lotes guardados, una vista previa de lo que se está
 * importando, y usa Terra Draw para dibujar un lote nuevo o editar el contorno de uno existente.
 */
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapaML, StyleSpecification } from "maplibre-gl";
// El worker de MapLibre se empaqueta aparte: hay que decirle a MapLibre dónde quedó.
import urlWorkerMapa from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode, ValidateNotSelfIntersecting } from "terra-draw";
import { TerraDrawMapLibreGLAdapter } from "terra-draw-maplibre-gl-adapter";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import type { PoligonoGeoJSON } from "@campolisto/shared";
import type { Lote } from "../api";
import { formatoHa, recuadro } from "../geo";

maplibregl.setWorkerUrl(urlWorkerMapa);

export type ModoMapa = "ver" | "dibujar" | "editar";
type Fondo = "satelite" | "calles";

interface Props {
  lotes: Lote[];
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
  modo: ModoMapa;
  /** Contorno a editar cuando modo = "editar" (solo polígonos de una parte). */
  geometriaEdicion?: Polygon | null;
  /** Se llama con el contorno dibujado o editado. */
  onGeometria: (g: Polygon | null) => void;
  /** Polígonos a mostrar como vista previa (importación). */
  vistaPrevia?: PoligonoGeoJSON[];
  /** Cuando cambia, el mapa se acomoda para mostrar estas geometrías. */
  encuadrar?: { clave: string; geometrias: PoligonoGeoJSON[] };
}

const VERDE = "#2E7D32";
const AMARILLO = "#FFD54F";

const ESTILO: StyleSpecification = {
  version: 8,
  sources: {
    satelite: {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Imágenes © Esri, Maxar, Earthstar Geographics",
    },
    calles: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap",
    },
  },
  layers: [
    { id: "fondo", type: "background", paint: { "background-color": "#DDE3D6" } },
    { id: "satelite", type: "raster", source: "satelite" },
    { id: "calles", type: "raster", source: "calles", layout: { visibility: "none" } },
  ],
};

const vacio: FeatureCollection = { type: "FeatureCollection", features: [] };

function aColeccion(lotes: Lote[], seleccionado: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: lotes
      .filter((l) => l.geometria)
      .map((l) => ({
        type: "Feature",
        id: l.id,
        geometry: l.geometria!,
        properties: { id: l.id, nombre: l.nombre, seleccionado: l.id === seleccionado },
      })),
  };
}

export function MapaLotes(props: Props) {
  const { lotes, seleccionado, onSeleccionar, modo, geometriaEdicion, onGeometria, vistaPrevia, encuadrar } = props;
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const dibujo = useRef<TerraDraw | null>(null);
  const etiquetas = useRef<maplibregl.Marker[]>([]);
  const [listo, setListo] = useState(false);
  const [fondo, setFondo] = useState<Fondo>("satelite");

  // Guardar las funciones y el modo actuales para usarlos dentro de los eventos del mapa
  const actual = useRef({ modo, onSeleccionar, onGeometria });
  actual.current = { modo, onSeleccionar, onGeometria };

  // Crear el mapa una sola vez
  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILO,
      center: [-62.08, -31.43], // San Francisco, Córdoba
      zoom: 11,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

    m.on("load", () => {
      m.addSource("lotes", { type: "geojson", data: vacio, promoteId: "id" });
      m.addLayer({
        id: "lotes-relleno",
        type: "fill",
        source: "lotes",
        paint: {
          "fill-color": ["case", ["get", "seleccionado"], AMARILLO, VERDE],
          "fill-opacity": ["case", ["get", "seleccionado"], 0.35, 0.22],
        },
      });
      m.addLayer({
        id: "lotes-borde",
        type: "line",
        source: "lotes",
        paint: {
          "line-color": ["case", ["get", "seleccionado"], AMARILLO, "#FFFFFF"],
          "line-width": ["case", ["get", "seleccionado"], 3, 1.5],
        },
      });
      m.addSource("previa", { type: "geojson", data: vacio });
      m.addLayer({ id: "previa-relleno", type: "fill", source: "previa", paint: { "fill-color": "#42A5F5", "fill-opacity": 0.25 } });
      m.addLayer({
        id: "previa-borde",
        type: "line",
        source: "previa",
        paint: { "line-color": "#1E88E5", "line-width": 2, "line-dasharray": [2, 1] },
      });

      m.on("click", "lotes-relleno", (e) => {
        if (actual.current.modo !== "ver") return;
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) actual.current.onSeleccionar(id);
      });
      m.on("mouseenter", "lotes-relleno", () => {
        if (actual.current.modo === "ver") m.getCanvas().style.cursor = "pointer";
      });
      m.on("mouseleave", "lotes-relleno", () => (m.getCanvas().style.cursor = ""));

      const td = new TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map: m }),
        modes: [
          new TerraDrawPolygonMode({
            validation: (feature, { updateType }) => {
              if (updateType === "finish" || updateType === "commit") return ValidateNotSelfIntersecting(feature);
              return { valid: true };
            },
            styles: { fillColor: AMARILLO, outlineColor: AMARILLO, fillOpacity: 0.3, outlineWidth: 3 },
          }),
          new TerraDrawSelectMode({
            flags: {
              polygon: {
                feature: {
                  draggable: false,
                  coordinates: { midpoints: true, draggable: true, deletable: true },
                },
              },
            },
            styles: { selectedPolygonColor: AMARILLO, selectedPolygonOutlineColor: AMARILLO, selectedPolygonFillOpacity: 0.3 },
          }),
        ],
      });
      td.start();
      const geometriaDe = (id: string | number) => {
        const f = td.getSnapshotFeature(id);
        return f?.geometry.type === "Polygon" ? (f.geometry as Polygon) : null;
      };
      td.on("finish", (id) => {
        const g = geometriaDe(id);
        if (g && actual.current.modo === "dibujar") {
          actual.current.onGeometria(g);
          // Un lote por vez: dejar el dibujo quieto hasta que se guarde o se cancele.
          td.setMode("static");
        }
      });
      td.on("change", (ids, tipo) => {
        if (actual.current.modo !== "editar" || tipo === "delete") return;
        const g = ids.length ? geometriaDe(ids[0]) : null;
        if (g) actual.current.onGeometria(g);
      });
      dibujo.current = td;
      setListo(true);
    });

    mapa.current = m;
    return () => {
      etiquetas.current.forEach((x) => x.remove());
      dibujo.current?.stop();
      dibujo.current = null;
      m.remove();
      mapa.current = null;
      setListo(false);
    };
  }, []);

  // Fondo satelital o calles
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    m.setLayoutProperty("satelite", "visibility", fondo === "satelite" ? "visible" : "none");
    m.setLayoutProperty("calles", "visibility", fondo === "calles" ? "visible" : "none");
  }, [fondo, listo]);

  // Lotes y etiquetas
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    (m.getSource("lotes") as GeoJSONSource).setData(aColeccion(lotes, seleccionado));
    etiquetas.current.forEach((x) => x.remove());
    etiquetas.current = lotes
      .filter((l) => l.geometria)
      .map((l) => {
        const r = recuadro([l.geometria!])!;
        const el = document.createElement("div");
        el.className = "etiqueta-lote" + (l.id === seleccionado ? " seleccionada" : "");
        el.innerHTML = `<b></b><span></span>`;
        el.querySelector("b")!.textContent = l.nombre;
        el.querySelector("span")!.textContent = formatoHa(l.superficie_ha);
        return new maplibregl.Marker({ element: el }).setLngLat([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]).addTo(m);
      });
  }, [lotes, seleccionado, listo]);

  // Vista previa de importación
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const fc: FeatureCollection = {
      type: "FeatureCollection",
      features: (vistaPrevia ?? []).map((g): Feature => ({ type: "Feature", geometry: g, properties: {} })),
    };
    (m.getSource("previa") as GeoJSONSource).setData(fc);
  }, [vistaPrevia, listo]);

  // Encuadre
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo || !encuadrar) return;
    const r = recuadro(encuadrar.geometrias);
    if (r) m.fitBounds(r, { padding: 60, maxZoom: 16, duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encuadrar?.clave, listo]);

  // Modo de dibujo / edición
  useEffect(() => {
    const td = dibujo.current;
    if (!td || !listo) return;
    td.clear();
    if (modo === "dibujar") {
      td.setMode("polygon");
    } else if (modo === "editar" && geometriaEdicion) {
      const id = crypto.randomUUID();
      const resultado = td.addFeatures([{ id, type: "Feature", geometry: geometriaEdicion, properties: { mode: "polygon" } }]);
      if (resultado[0]?.valid) {
        td.setMode("select");
        td.selectFeature(id);
      } else {
        td.setMode("static");
      }
    } else {
      td.setMode("static");
    }
    // Solo reaccionar al cambio de modo (la geometría inicial se toma al entrar en edición)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, listo]);

  return (
    <div className="mapa-contenedor">
      <div ref={contenedor} className="mapa" data-testid="mapa" />
      <div className="mapa-fondos">
        <button className={fondo === "satelite" ? "activa" : ""} onClick={() => setFondo("satelite")}>
          Satélite
        </button>
        <button className={fondo === "calles" ? "activa" : ""} onClick={() => setFondo("calles")}>
          Calles
        </button>
      </div>
      {modo === "dibujar" && (
        <div className="mapa-ayuda">Hacé clic en cada esquina del lote. Clic en el primer punto (o en el último dos veces) para cerrar.</div>
      )}
      {modo === "editar" && (
        <div className="mapa-ayuda">Arrastrá los vértices para corregir el contorno. Los puntos intermedios agregan vértices nuevos.</div>
      )}
    </div>
  );
}

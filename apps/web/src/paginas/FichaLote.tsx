import { useEffect, useState } from "react";
import type { Intensidad, TipoHallazgo } from "@campolisto/shared";
import { api, type Campania, type FichaLote as Ficha } from "../api";
import { Adjuntos } from "../componentes/Adjuntos";
import { NOMBRE_SIEMBRA } from "../componentes/CultivosLote";
import { NOMBRE_LABOR } from "./Ordenes";
import { formatoHa } from "../geo";

const usd = (n: number | null | undefined) => (n == null ? "—" : `US$ ${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`);
export const NOMBRE_HALLAZGO: Record<TipoHallazgo, string> = { maleza: "Maleza", plaga: "Plaga", enfermedad: "Enfermedad", otro: "Otro" };
const NOMBRE_INTENSIDAD: Record<Intensidad, string> = { baja: "baja", media: "media", alta: "alta" };

type Evento =
  | { tipo: "labor"; fecha: string; d: Ficha["labores"][number] }
  | { tipo: "monitoreo"; fecha: string; d: Ficha["monitoreos"][number] }
  | { tipo: "siembra"; fecha: string; d: Ficha["cultivos"][number] };

/** Ficha histórica del lote en una campaña: todo lo que pasó, en orden, con sus costos. */
export function FichaLote({ loteId, onCerrar }: { loteId: string; onCerrar: () => void }) {
  const [campanias, setCampanias] = useState<Campania[]>([]);
  const [campaniaId, setCampaniaId] = useState("");
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.campanias().then((c) => {
      setCampanias(c);
      const hoy = new Date().toISOString().slice(0, 10);
      setCampaniaId((c.find((x) => x.fecha_inicio <= hoy && hoy <= x.fecha_fin) ?? c[c.length - 1])?.id ?? "");
    });
  }, []);
  useEffect(() => {
    if (!campaniaId) return;
    setFicha(null);
    api.ficha(loteId, campaniaId).then(setFicha).catch((e) => setError(e.message));
  }, [loteId, campaniaId]);

  const eventos: Evento[] = ficha
    ? [
        ...ficha.labores.map((d) => ({ tipo: "labor" as const, fecha: d.fecha, d })),
        ...ficha.monitoreos.map((d) => ({ tipo: "monitoreo" as const, fecha: d.fecha, d })),
        // La siembra del cultivo se muestra solo si no hay una labor de siembra ese día
        ...ficha.cultivos
          .filter((c) => c.fecha_siembra && !ficha.labores.some((l) => l.tipo === "siembra" && l.fecha === c.fecha_siembra))
          .map((d) => ({ tipo: "siembra" as const, fecha: d.fecha_siembra!, d })),
      ].sort((a, b) => a.fecha.localeCompare(b.fecha))
    : [];

  return (
    <div className="pagina ficha">
      <div className="acciones no-imprimir">
        <button className="enlace" onClick={onCerrar}>
          ← Volver al mapa
        </button>
        <span style={{ flex: 1 }} />
        <select value={campaniaId} onChange={(e) => setCampaniaId(e.target.value)} aria-label="Campaña">
          {campanias.map((c) => (
            <option key={c.id} value={c.id}>
              Campaña {c.nombre}
            </option>
          ))}
        </select>
        <button onClick={() => window.print()}>Imprimir / PDF</button>
      </div>
      {!campanias.length && <p className="aviso">Creá una campaña para ver la ficha del lote.</p>}
      {error && <p className="error">{error}</p>}
      {campaniaId && !ficha && !error && <div className="cargando">Cargando…</div>}

      {ficha && (
        <>
          <div className="encabezado-orden">
            <div>
              <h2>
                Ficha del lote {ficha.lote.nombre} · Campaña {ficha.campania.nombre}
              </h2>
              <p className="tenue">
                {ficha.lote.establecimiento} · {formatoHa(ficha.lote.superficie_ha)} · {ficha.lote.condicion}
                {ficha.lote.propietario ? ` (${ficha.lote.propietario})` : ""}
              </p>
            </div>
          </div>

          <div className="tarjetas-resumen">
            <div className="tarjeta">
              <span className="tenue">Cultivos</span>
              <b>{ficha.cultivos.map((c) => `${c.cultivo} ${NOMBRE_SIEMBRA[c.siembra]}`).join(" / ") || "—"}</b>
            </div>
            <div className="tarjeta">
              <span className="tenue">Costo directo</span>
              <b>{usd(ficha.costos.total_usd_ha)}/ha</b>
              <span className="tenue">{usd(ficha.costos.total_usd)} total</span>
            </div>
            <div className="tarjeta">
              <span className="tenue">Lluvia en la campaña</span>
              <b>{ficha.lluvias.total_mm.toLocaleString("es-AR")} mm</b>
            </div>
            <div className="tarjeta">
              <span className="tenue">Labores / monitoreos</span>
              <b>
                {ficha.labores.length} / {ficha.monitoreos.length}
              </b>
            </div>
          </div>

          <h3>Costos por hectárea</h3>
          <table className="tabla">
            <tbody>
              <tr>
                <td>Insumos (a costo promedio)</td>
                <td className="num">{usd(ficha.costos.insumos_usd_ha)}</td>
                <td className="num tenue">{usd(ficha.costos.insumos_usd)}</td>
              </tr>
              <tr>
                <td>Labores de contratistas</td>
                <td className="num">{usd(ficha.costos.labores_contratistas_usd_ha)}</td>
                <td className="num tenue">{usd(ficha.costos.labores_contratistas_usd)}</td>
              </tr>
              <tr>
                <td>Labores propias</td>
                <td className="num">{usd(ficha.costos.labores_propias_usd_ha)}</td>
                <td className="num tenue">{usd(ficha.costos.labores_propias_usd)}</td>
              </tr>
              <tr>
                <td>
                  <b>Total</b>
                </td>
                <td className="num">
                  <b>{usd(ficha.costos.total_usd_ha)}</b>
                </td>
                <td className="num">
                  <b>{usd(ficha.costos.total_usd)}</b>
                </td>
              </tr>
            </tbody>
          </table>

          <h3>Historia</h3>
          {eventos.length === 0 && <p className="tenue">Todavía no hay eventos en esta campaña.</p>}
          <ol className="linea-tiempo">
            {eventos.map((ev) => (
              <li key={ev.tipo + ev.d.id} className={`evento evento-${ev.tipo}`}>
                <span className="fecha">{ev.fecha}</span>
                {ev.tipo === "siembra" && (
                  <div>
                    <b>
                      Siembra de {ev.d.cultivo} {NOMBRE_SIEMBRA[ev.d.siembra]}
                    </b>
                    {ev.d.variedad && <span className="tenue"> · {ev.d.variedad}</span>}
                  </div>
                )}
                {ev.tipo === "labor" && (
                  <div>
                    <b>
                      {NOMBRE_LABOR[ev.d.tipo]}
                      {ev.d.tipo === "siembra" && ficha.cultivos.find((c) => c.fecha_siembra === ev.fecha)
                        ? ` de ${ficha.cultivos.find((c) => c.fecha_siembra === ev.fecha)!.cultivo}`
                        : ""}
                    </b>
                    <span className="tenue">
                      {" "}
                      · {formatoHa(ev.d.superficie_trabajada_ha)} · {ev.d.contratista ?? "propia"}
                      {ev.d.orden_numero ? ` · OT N° ${ev.d.orden_numero}` : ""}
                    </span>
                    {ev.d.insumos.length > 0 && (
                      <div className="tenue">{ev.d.insumos.map((i) => `${i.insumo} ${i.dosis_por_ha} ${i.unidad}/ha`).join(" · ")}</div>
                    )}
                    <div className="tenue">
                      Costo: labor {usd(ev.d.costo_labor_usd)} + insumos {usd(ev.d.costo_insumos_usd)}
                    </div>
                    {ev.d.observaciones && <div>{ev.d.observaciones}</div>}
                  </div>
                )}
                {ev.tipo === "monitoreo" && (
                  <div>
                    <b>Monitoreo</b>
                    {ev.d.estado_fenologico && <span className="tenue"> · estado {ev.d.estado_fenologico}</span>}
                    {ev.d.cargado_por && <span className="tenue"> · {ev.d.cargado_por}</span>}
                    <ul className="hallazgos">
                      {ev.d.hallazgos.map((h, i) => (
                        <li key={i}>
                          <span className={`intensidad intensidad-${h.intensidad}`}>{NOMBRE_INTENSIDAD[h.intensidad]}</span> {NOMBRE_HALLAZGO[h.tipo]}:{" "}
                          {h.nombre}
                          {h.notas ? ` — ${h.notas}` : ""}
                        </li>
                      ))}
                    </ul>
                    {ev.d.observaciones && <div>{ev.d.observaciones}</div>}
                    {ev.d.cantidad_fotos > 0 && <Adjuntos entidad="monitoreo" entidadId={ev.d.id} puedeSubir={false} titulo="" />}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {ficha.ordenes.length > 0 && (
            <>
              <h3>Órdenes de trabajo</h3>
              <ul className="lista-simple">
                {ficha.ordenes.map((o) => (
                  <li key={o.id}>
                    <span>
                      N° {o.numero} · {NOMBRE_LABOR[o.tipo]} · {o.fecha}
                    </span>
                    <span className="tenue">{o.anulada ? "anulada" : o.realizada ? "realizada" : "pendiente"}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {ficha.lluvias.meses.length > 0 && (
            <>
              <h3>Lluvias del campo</h3>
              <div className="barras-lluvia">
                {ficha.lluvias.meses.map((m) => (
                  <div key={m.mes} title={`${m.mm} mm`}>
                    <div className="barra" style={{ height: `${Math.min(100, (m.mm / Math.max(...ficha.lluvias.meses.map((x) => x.mm))) * 100)}%` }} />
                    <span>{m.mes.slice(5)}</span>
                    <span className="tenue">{m.mm}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

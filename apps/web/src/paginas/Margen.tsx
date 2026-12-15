import { useEffect, useMemo, useState } from "react";
import { TIPOS_SIEMBRA } from "@campolisto/shared";
import { api, type Campania, type ReporteMargen } from "../api";
import { NOMBRE_SIEMBRA } from "../componentes/CultivosLote";
import { formatoHa } from "../geo";

const usd = (n: number | null | undefined, dec = 0) =>
  n == null ? "—" : `US$ ${n.toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
const qq = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} qq`);

export function Margen() {
  const [campanias, setCampanias] = useState<Campania[]>([]);
  const [campaniaId, setCampaniaId] = useState("");
  const [cultivo, setCultivo] = useState("");
  const [siembra, setSiembra] = useState("");
  const [cultivosDisponibles, setCultivosDisponibles] = useState<string[]>([]);
  const [reporte, setReporte] = useState<ReporteMargen | null>(null);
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
    api.cultivos({ campania_id: campaniaId }).then((c) => setCultivosDisponibles([...new Set(c.map((x) => x.cultivo))].sort()));
  }, [campaniaId]);
  useEffect(() => {
    if (!campaniaId) return;
    setError(null);
    api.margen({ campania_id: campaniaId, cultivo, siembra }).then(setReporte).catch((e) => setError(e.message));
  }, [campaniaId, cultivo, siembra]);

  const maxAbs = useMemo(() => Math.max(1, ...(reporte?.lotes ?? []).map((l) => Math.abs(l.margen_usd_ha ?? 0))), [reporte]);

  function exportarCsv() {
    if (!reporte) return;
    const cab = ["Campo", "Lote", "Condición", "Cultivos", "Superficie ha", "Rinde t/ha", "Precio USD/t", "Ingreso USD", "Labores USD", "Insumos USD", "Costo USD/ha", "Margen USD", "Margen USD/ha", "Margen qq/ha", "Rinde indiferencia qq/ha"];
    const filas = reporte.lotes.map((l) => [l.establecimiento, l.lote, l.condicion, l.cultivos ?? "", l.superficie_ha, l.rinde_t_ha ?? "", l.precio_ref_usd_t ?? "", l.ingreso_usd, l.costo_labores_usd, l.costo_insumos_usd, l.costo_usd_ha ?? "", l.margen_usd, l.margen_usd_ha ?? "", l.margen_qq_ha ?? "", l.rinde_indiferencia_qq_ha ?? ""]);
    const csv = [cab, ...filas].map((f) => f.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `margen-bruto-${campanias.find((c) => c.id === campaniaId)?.nombre.replace("/", "-") ?? ""}.csv`;
    a.click();
  }

  return (
    <div className="pagina pagina-ancha">
      <div className="fila-titulo">
        <h2>Margen bruto</h2>
        <div className="acciones no-imprimir">
          <select value={campaniaId} onChange={(e) => setCampaniaId(e.target.value)} aria-label="Campaña">
            {campanias.map((c) => (
              <option key={c.id} value={c.id}>
                Campaña {c.nombre}
              </option>
            ))}
          </select>
          <select value={cultivo} onChange={(e) => setCultivo(e.target.value)} aria-label="Cultivo">
            <option value="">Todos los cultivos</option>
            {cultivosDisponibles.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select value={siembra} onChange={(e) => setSiembra(e.target.value)} aria-label="Siembra">
            <option value="">1ra, 2da y tardío</option>
            {TIPOS_SIEMBRA.map((t) => (
              <option key={t} value={t}>
                Solo {NOMBRE_SIEMBRA[t]}
              </option>
            ))}
          </select>
          <button onClick={exportarCsv} disabled={!reporte?.lotes.length}>
            Exportar CSV
          </button>
          <button onClick={() => window.print()}>Imprimir</button>
        </div>
      </div>
      <p className="tenue">
        Ingreso = superficie × rinde (real si está cargado, si no el estimado) × precio esperado. Costos directos = labores + insumos a costo promedio. El
        margen en quintales usa el precio del cultivo del lote; el rinde de indiferencia es lo que hay que cosechar para cubrir los costos.
      </p>
      {!campanias.length && <p className="aviso">Creá una campaña y cargá los cultivos de cada lote para ver el margen.</p>}
      {error && <p className="error">{error}</p>}

      {reporte && (
        <>
          <div className="tarjetas-resumen">
            <div className="tarjeta">
              <span className="tenue">Superficie</span>
              <b>{formatoHa(reporte.totales.superficie_ha)}</b>
            </div>
            <div className="tarjeta">
              <span className="tenue">Ingreso esperado</span>
              <b>{usd(reporte.totales.ingreso_usd)}</b>
            </div>
            <div className="tarjeta">
              <span className="tenue">Costos directos</span>
              <b>{usd(reporte.totales.costo_total_usd)}</b>
            </div>
            <div className="tarjeta">
              <span className="tenue">Margen bruto</span>
              <b className={reporte.totales.margen_usd < 0 ? "negativo" : ""}>{usd(reporte.totales.margen_usd)}</b>
              <span className="tenue">{usd(reporte.totales.margen_usd_ha)}/ha</span>
            </div>
          </div>

          <table className="tabla" data-testid="tabla-margen">
            <thead>
              <tr>
                <th>Lote</th>
                <th>Cultivos</th>
                <th className="num">Sup.</th>
                <th className="num">Rinde</th>
                <th className="num">Ingreso/ha</th>
                <th className="num">Costo/ha</th>
                <th className="num">Margen/ha</th>
                <th className="num">Margen qq/ha</th>
                <th className="num">Indiferencia</th>
                <th style={{ width: "18%" }} />
              </tr>
            </thead>
            <tbody>
              {reporte.lotes.map((l) => {
                const ingresoHa = l.superficie_ha > 0 ? l.ingreso_usd / l.superficie_ha : null;
                const pct = ((l.margen_usd_ha ?? 0) / maxAbs) * 50;
                return (
                  <tr key={l.lote_id}>
                    <td>
                      {l.lote}
                      <div className="tenue">
                        {l.establecimiento}
                        {l.condicion !== "propio" ? ` · ${l.condicion}` : ""}
                      </div>
                    </td>
                    <td>{l.cultivos ?? "—"}</td>
                    <td className="num">{formatoHa(l.superficie_ha)}</td>
                    <td className="num">{l.rinde_t_ha != null ? `${l.rinde_t_ha.toLocaleString("es-AR")} t` : "—"}</td>
                    <td className="num">{usd(ingresoHa)}</td>
                    <td className="num">{usd(l.costo_usd_ha)}</td>
                    <td className={"num" + ((l.margen_usd_ha ?? 0) < 0 ? " negativo" : "")}>
                      <b>{usd(l.margen_usd_ha)}</b>
                    </td>
                    <td className="num">{qq(l.margen_qq_ha)}</td>
                    <td className="num">{qq(l.rinde_indiferencia_qq_ha)}</td>
                    <td>
                      <div className="barra-margen">
                        <div
                          className={(l.margen_usd_ha ?? 0) < 0 ? "neg" : "pos"}
                          style={pct >= 0 ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${-pct}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
              {reporte.lotes.length === 0 && (
                <tr>
                  <td colSpan={10} className="tenue">
                    No hay lotes con cultivos o labores en esta campaña{cultivo || siembra ? " para ese filtro" : ""}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

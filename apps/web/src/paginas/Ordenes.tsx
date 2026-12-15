import { useEffect, useMemo, useState, type FormEvent } from "react";
import { TIPOS_LABOR, type EstadoOrden, type OrdenTrabajoInput, type SaldoStock, type TipoLabor } from "@campolisto/shared";
import { api, type Campania, type Deposito, type Establecimiento, type Insumo, type Lote, type OrdenTrabajo } from "../api";
import { formatoHa } from "../geo";
import { Adjuntos } from "../componentes/Adjuntos";

export const NOMBRE_LABOR: Record<TipoLabor, string> = {
  siembra: "Siembra",
  pulverizacion: "Pulverización",
  fertilizacion: "Fertilización",
  cosecha: "Cosecha",
  labranza: "Labranza",
  monitoreo: "Monitoreo",
  otra: "Otra",
};

const NOMBRE_ESTADO: Record<EstadoOrden, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  completada: "Completada",
  anulada: "Anulada",
};

const hoy = () => new Date().toISOString().slice(0, 10);
const num = (s: string) => {
  const n = Number(s.replace(",", "."));
  return s.trim() && Number.isFinite(n) ? n : null;
};
const fmt = (n: number, dec = 2) => n.toLocaleString("es-AR", { maximumFractionDigits: dec });

interface Maestros {
  campos: Establecimiento[];
  lotes: Lote[];
  campanias: Campania[];
  insumos: Insumo[];
  depositos: Deposito[];
  stock: SaldoStock[];
}

export function Ordenes({ puedeEditar }: { puedeEditar: boolean }) {
  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const [maestros, setMaestros] = useState<Maestros | null>(null);
  const [vista, setVista] = useState<{ tipo: "lista" } | { tipo: "nueva" } | { tipo: "editar"; orden: OrdenTrabajo } | { tipo: "detalle"; id: string }>({ tipo: "lista" });
  const [filtro, setFiltro] = useState<"abiertas" | "todas">("abiertas");
  const [error, setError] = useState<string | null>(null);

  const cargar = async () => {
    try {
      const [o, campos, lotes, campanias, insumos, depositos, stock] = await Promise.all([
        api.ordenes(),
        api.establecimientos(),
        api.lotes(),
        api.campanias(),
        api.insumos(),
        api.depositos(),
        api.stock(),
      ]);
      setOrdenes(o);
      setMaestros({ campos, lotes, campanias, insumos, depositos, stock });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    cargar();
  }, []);

  if (!maestros) return <div className="cargando">Cargando…</div>;

  if (vista.tipo === "nueva" || vista.tipo === "editar") {
    const existente = vista.tipo === "editar" ? vista.orden : undefined;
    return (
      <div className="pagina">
        <FormOrden
          maestros={maestros}
          existente={existente}
          onCancelar={() => setVista(existente ? { tipo: "detalle", id: existente.id } : { tipo: "lista" })}
          onGuardar={async (d) => {
            const o = existente ? await api.editarOrden(existente.id, d) : await api.crearOrden(d);
            await cargar();
            setVista({ tipo: "detalle", id: o.id });
          }}
        />
      </div>
    );
  }

  if (vista.tipo === "detalle") {
    return (
      <div className="pagina">
        <DetalleOrden
          id={vista.id}
          maestros={maestros}
          puedeEditar={puedeEditar}
          onVolver={() => {
            cargar();
            setVista({ tipo: "lista" });
          }}
          onEditar={(o) => setVista({ tipo: "editar", orden: o })}
        />
      </div>
    );
  }

  const visibles = ordenes.filter((o) => filtro === "todas" || o.estado === "pendiente" || o.estado === "en_curso");

  return (
    <div className="pagina">
      <div className="fila-titulo">
        <h2>Órdenes de trabajo</h2>
        {puedeEditar && (
          <button className="primario" onClick={() => setVista({ tipo: "nueva" })}>
            + Nueva orden
          </button>
        )}
      </div>
      <p className="tenue">Programá la labor con lotes, insumos y dosis. El operario la ejecuta desde la app y acá se ve el avance.</p>
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button className={filtro === "abiertas" ? "primario" : ""} onClick={() => setFiltro("abiertas")}>
          Pendientes y en curso
        </button>
        <button className={filtro === "todas" ? "primario" : ""} onClick={() => setFiltro("todas")}>
          Todas
        </button>
      </div>
      <table className="tabla">
        <thead>
          <tr>
            <th>N°</th>
            <th>Fecha</th>
            <th>Labor</th>
            <th>Lotes</th>
            <th className="num">Sup.</th>
            <th>Contratista</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((o) => (
            <tr key={o.id} className="clicable" onClick={() => setVista({ tipo: "detalle", id: o.id })}>
              <td>{o.numero}</td>
              <td>{o.fecha}</td>
              <td>{NOMBRE_LABOR[o.tipo]}</td>
              <td>{o.lotes.map((l) => l.lote).join(", ")}</td>
              <td className="num">{formatoHa(o.superficie_ha)}</td>
              <td>{o.contratista ?? "—"}</td>
              <td>
                <span className={`estado estado-${o.estado}`}>{NOMBRE_ESTADO[o.estado]}</span>
                {o.estado === "en_curso" && <span className="tenue"> {o.avance_pct}%</span>}
              </td>
            </tr>
          ))}
          {visibles.length === 0 && (
            <tr>
              <td colSpan={7} className="tenue">
                No hay órdenes {filtro === "abiertas" ? "abiertas" : ""}.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function FormOrden({ maestros, existente, onGuardar, onCancelar }: { maestros: Maestros; existente?: OrdenTrabajo; onGuardar: (d: OrdenTrabajoInput) => Promise<void>; onCancelar: () => void }) {
  const campaniaVigente = maestros.campanias.find((c) => c.fecha_inicio <= hoy() && hoy() <= c.fecha_fin)?.id ?? "";
  const [tipo, setTipo] = useState<TipoLabor>(existente?.tipo ?? "pulverizacion");
  const [fecha, setFecha] = useState(existente?.fecha ?? hoy());
  const [campania, setCampania] = useState(existente?.campania_id ?? campaniaVigente);
  const [deposito, setDeposito] = useState(existente?.deposito_id ?? maestros.depositos[0]?.id ?? "");
  const [contratista, setContratista] = useState(existente?.contratista ?? "");
  const [costo, setCosto] = useState(existente?.costo_usd_ha?.toString() ?? "");
  const [instrucciones, setInstrucciones] = useState(existente?.instrucciones ?? "");
  const [campo, setCampo] = useState(() => {
    const primero = existente?.lotes[0]?.lote_id;
    return maestros.lotes.find((l) => l.id === primero)?.establecimiento_id ?? maestros.campos[0]?.id ?? "";
  });
  /** lote_id -> hectáreas a trabajar (texto editable) */
  const [lotesSel, setLotesSel] = useState<Record<string, string>>(() =>
    Object.fromEntries((existente?.lotes ?? []).map((l) => [l.lote_id, String(l.superficie_ha)])),
  );
  const [insumos, setInsumos] = useState<{ insumo_id: string; dosis: string }[]>(
    existente?.insumos.map((i) => ({ insumo_id: i.insumo_id, dosis: String(i.dosis_por_ha) })) ?? [{ insumo_id: "", dosis: "" }],
  );
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const lotesCampo = maestros.lotes.filter((l) => l.establecimiento_id === campo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
  const totalHa = Object.values(lotesSel).reduce((a, v) => a + (num(v) ?? 0), 0);
  const stockEn = (insumoId: string) =>
    maestros.stock.filter((s) => s.insumo_id === insumoId && s.deposito_id === deposito).reduce((a, s) => a + s.cantidad, 0);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const lotes = Object.entries(lotesSel).map(([lote_id, ha]) => ({ lote_id, superficie_ha: num(ha) }));
    if (!lotes.length) return setError("Elegí al menos un lote.");
    if (lotes.some((l) => !l.superficie_ha || l.superficie_ha <= 0)) return setError("Cada lote necesita superficie mayor a cero.");
    const ins = insumos.filter((i) => i.insumo_id).map((i) => ({ insumo_id: i.insumo_id, dosis_por_ha: num(i.dosis) }));
    if (ins.some((i) => i.dosis_por_ha == null || i.dosis_por_ha < 0)) return setError("Revisá las dosis de los insumos.");
    setGuardando(true);
    try {
      await onGuardar({
        tipo,
        fecha,
        campania_id: campania || null,
        deposito_id: deposito || null,
        contratista: contratista.trim() || null,
        costo_usd_ha: num(costo),
        instrucciones: instrucciones.trim() || null,
        lotes: lotes as { lote_id: string; superficie_ha: number }[],
        insumos: ins as { insumo_id: string; dosis_por_ha: number }[],
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="columna" onSubmit={enviar}>
      <h2>{existente ? `Editar orden N° ${existente.numero}` : "Nueva orden de trabajo"}</h2>
      <div className="tarjeta formulario-linea">
        <label>
          Labor
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoLabor)}>
            {TIPOS_LABOR.map((t) => (
              <option key={t} value={t}>
                {NOMBRE_LABOR[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha programada
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </label>
        <label>
          Campaña
          <select value={campania} onChange={(e) => setCampania(e.target.value)}>
            <option value="">—</option>
            {maestros.campanias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Contratista
          <input value={contratista} onChange={(e) => setContratista(e.target.value)} placeholder="Propio si queda vacío" />
        </label>
        <label>
          Costo labor (USD/ha)
          <input value={costo} onChange={(e) => setCosto(e.target.value)} inputMode="decimal" />
        </label>
      </div>

      <div className="tarjeta columna">
        <div className="fila-titulo">
          <h3>Lotes · {formatoHa(totalHa)}</h3>
          <select value={campo} onChange={(e) => setCampo(e.target.value)} aria-label="Campo">
            {maestros.campos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        {lotesCampo.length === 0 && <p className="tenue">Este campo no tiene lotes.</p>}
        <div className="grilla-lotes">
          {lotesCampo.map((l) => {
            const elegido = l.id in lotesSel;
            return (
              <label key={l.id} className={"lote-check" + (elegido ? " elegido" : "")}>
                <span>
                  <input
                    type="checkbox"
                    checked={elegido}
                    onChange={(e) => {
                      const copia = { ...lotesSel };
                      if (e.target.checked) copia[l.id] = l.superficie_ha != null ? String(l.superficie_ha) : "";
                      else delete copia[l.id];
                      setLotesSel(copia);
                    }}
                  />{" "}
                  {l.nombre}
                </span>
                {elegido ? (
                  <input
                    className="compacto"
                    value={lotesSel[l.id]}
                    onChange={(e) => setLotesSel({ ...lotesSel, [l.id]: e.target.value })}
                    inputMode="decimal"
                    aria-label={`Hectáreas ${l.nombre}`}
                  />
                ) : (
                  <span className="tenue">{formatoHa(l.superficie_ha)}</span>
                )}
              </label>
            );
          })}
        </div>
      </div>

      <div className="tarjeta columna">
        <div className="fila-titulo">
          <h3>Insumos</h3>
          <label>
            Retirar de
            <select value={deposito} onChange={(e) => setDeposito(e.target.value)}>
              <option value="">Sin depósito (no descuenta stock)</option>
              {maestros.depositos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        <table className="tabla">
          <thead>
            <tr>
              <th>Insumo</th>
              <th className="num">Dosis / ha</th>
              <th className="num">Total a retirar</th>
              {deposito && <th className="num">Stock en depósito</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {insumos.map((it, i) => {
              const ins = maestros.insumos.find((x) => x.id === it.insumo_id);
              const total = (num(it.dosis) ?? 0) * totalHa;
              const disponible = it.insumo_id ? stockEn(it.insumo_id) : 0;
              return (
                <tr key={i}>
                  <td>
                    <select
                      value={it.insumo_id}
                      onChange={(e) => setInsumos(insumos.map((x, j) => (j === i ? { ...x, insumo_id: e.target.value } : x)))}
                      aria-label={`Insumo ${i + 1}`}
                    >
                      <option value="">Elegí…</option>
                      {maestros.insumos.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nombre} ({x.unidad})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="num">
                    <input
                      className="compacto"
                      value={it.dosis}
                      onChange={(e) => setInsumos(insumos.map((x, j) => (j === i ? { ...x, dosis: e.target.value } : x)))}
                      inputMode="decimal"
                      aria-label={`Dosis ${i + 1}`}
                    />
                  </td>
                  <td className="num">{ins ? `${fmt(total, 2)} ${ins.unidad}` : "—"}</td>
                  {deposito && (
                    <td className={"num" + (ins && disponible < total ? " negativo" : "")}>
                      {ins ? `${fmt(disponible, 2)} ${ins.unidad}` : "—"}
                      {ins && disponible < total && " ⚠ falta"}
                    </td>
                  )}
                  <td>
                    {insumos.length > 1 && (
                      <button type="button" className="enlace peligro" onClick={() => setInsumos(insumos.filter((_, j) => j !== i))}>
                        Quitar
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="enlace" onClick={() => setInsumos([...insumos, { insumo_id: "", dosis: "" }])}>
          + Agregar insumo
        </button>
      </div>

      <label className="tarjeta">
        Instrucciones para el operario o contratista
        <textarea value={instrucciones} onChange={(e) => setInstrucciones(e.target.value)} rows={3} placeholder="Ej: aplicar con viento menor a 15 km/h, 80 l/ha de caldo" />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button className="primario" disabled={guardando}>
          {guardando ? "Guardando…" : existente ? "Guardar cambios" : "Crear orden"}
        </button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function DetalleOrden({ id, maestros, puedeEditar, onVolver, onEditar }: { id: string; maestros: Maestros; puedeEditar: boolean; onVolver: () => void; onEditar: (o: OrdenTrabajo) => void }) {
  const [orden, setOrden] = useState<OrdenTrabajo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = () => api.orden(id).then(setOrden).catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /** Dosis real promedio por insumo (ponderada por superficie de cada labor). */
  const real = useMemo(() => {
    const acum = new Map<string, { ha: number; total: number }>();
    for (const l of orden?.labores ?? []) {
      const ha = l.superficie_ha ?? orden!.lotes.find((x) => x.lote === l.lote)?.superficie_ha ?? 0;
      for (const i of l.insumos) {
        const a = acum.get(i.insumo_id) ?? { ha: 0, total: 0 };
        a.ha += ha;
        a.total += i.dosis_por_ha * ha;
        acum.set(i.insumo_id, a);
      }
    }
    return acum;
  }, [orden]);

  if (error) return <p className="error">{error}</p>;
  if (!orden) return <div className="cargando">Cargando…</div>;
  const empresaCampo = maestros.campos.find((c) => c.id === maestros.lotes.find((l) => l.id === orden.lotes[0]?.lote_id)?.establecimiento_id);
  const haHecha = orden.lotes.filter((l) => l.realizada).reduce((a, l) => a + l.superficie_ha, 0);

  return (
    <div className="columna orden-imprimible">
      <div className="acciones no-imprimir">
        <button className="enlace" onClick={onVolver}>
          ← Volver
        </button>
        <span style={{ flex: 1 }} />
        <button onClick={() => window.print()}>Imprimir / PDF</button>
        {puedeEditar && orden.estado !== "anulada" && (
          <>
            <button onClick={() => onEditar(orden)}>Editar</button>
            <button
              className="peligro"
              onClick={async () => {
                if (!window.confirm(`¿Anular la orden N° ${orden.numero}?`)) return;
                await api.anularOrden(orden.id).catch((e) => setError(e.message));
                cargar();
              }}
            >
              Anular
            </button>
          </>
        )}
      </div>

      <div className="encabezado-orden">
        <div>
          <h2>Orden de trabajo N° {orden.numero}</h2>
          <p className="tenue">
            {NOMBRE_LABOR[orden.tipo]} · {empresaCampo?.nombre ?? ""} {orden.campania ? `· Campaña ${orden.campania}` : ""}
          </p>
        </div>
        <span className={`estado estado-${orden.estado}`}>
          {NOMBRE_ESTADO[orden.estado]}
          {orden.estado === "en_curso" && ` ${orden.avance_pct}%`}
        </span>
      </div>

      <dl className="datos tarjeta">
        <dt>Fecha programada</dt>
        <dd>{orden.fecha}</dd>
        <dt>Contratista</dt>
        <dd>{orden.contratista ?? "Propio"}</dd>
        <dt>Costo labor</dt>
        <dd>{orden.costo_usd_ha != null ? `US$ ${orden.costo_usd_ha}/ha · US$ ${fmt(orden.costo_usd_ha * orden.superficie_ha)} total` : "—"}</dd>
        <dt>Retirar insumos de</dt>
        <dd>{orden.deposito ?? "—"}</dd>
        <dt>Emitida por</dt>
        <dd>{orden.creado_por ?? "—"}</dd>
      </dl>

      <h3>
        Lotes · {formatoHa(orden.superficie_ha)} <span className="tenue">({formatoHa(haHecha)} realizadas)</span>
      </h3>
      <table className="tabla">
        <thead>
          <tr>
            <th>Lote</th>
            <th className="num">Superficie</th>
            <th>Realizado</th>
          </tr>
        </thead>
        <tbody>
          {orden.lotes.map((l) => (
            <tr key={l.lote_id}>
              <td>{l.lote}</td>
              <td className="num">{formatoHa(l.superficie_ha)}</td>
              <td>{l.realizada ? `✓ ${l.fecha_realizada}` : <span className="casilla" />}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {orden.insumos.length > 0 && (
        <>
          <h3>Insumos</h3>
          <table className="tabla">
            <thead>
              <tr>
                <th>Insumo</th>
                <th className="num">Dosis programada</th>
                <th className="num">Total a retirar</th>
                <th className="num">Dosis real (promedio)</th>
              </tr>
            </thead>
            <tbody>
              {orden.insumos.map((i) => {
                const r = real.get(i.insumo_id);
                const dosisReal = r && r.ha > 0 ? r.total / r.ha : null;
                const desvio = dosisReal != null && i.dosis_por_ha > 0 ? ((dosisReal - i.dosis_por_ha) / i.dosis_por_ha) * 100 : null;
                return (
                  <tr key={i.insumo_id}>
                    <td>{i.insumo}</td>
                    <td className="num">
                      {fmt(i.dosis_por_ha, 3)} {i.unidad}/ha
                    </td>
                    <td className="num">
                      {fmt(i.total, 2)} {i.unidad}
                    </td>
                    <td className={"num" + (desvio != null && Math.abs(desvio) > 5 ? " negativo" : "")}>
                      {dosisReal != null ? `${fmt(dosisReal, 3)} ${i.unidad}/ha` : "—"}
                      {desvio != null && Math.abs(desvio) >= 0.5 && ` (${desvio > 0 ? "+" : ""}${fmt(desvio, 0)}%)`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {orden.instrucciones && (
        <>
          <h3>Instrucciones</h3>
          <p className="tarjeta instrucciones">{orden.instrucciones}</p>
        </>
      )}

      {(orden.labores?.length ?? 0) > 0 && (
        <div className="no-imprimir">
          <h3>Labores registradas</h3>
          <table className="tabla">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Lote</th>
                <th className="num">Superficie</th>
                <th>Insumos aplicados</th>
                <th>Cargó</th>
              </tr>
            </thead>
            <tbody>
              {orden.labores!.map((l) => (
                <tr key={l.id}>
                  <td>{l.fecha}</td>
                  <td>{l.lote}</td>
                  <td className="num">{l.superficie_ha != null ? formatoHa(l.superficie_ha) : "todo el lote"}</td>
                  <td>{l.insumos.map((i) => `${i.insumo} ${fmt(i.dosis_por_ha, 3)} ${i.unidad}/ha`).join(", ") || "—"}</td>
                  <td>{l.cargado_por ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="tarjeta no-imprimir">
        <Adjuntos entidad="orden" entidadId={orden.id} puedeSubir={puedeEditar} titulo="Adjuntos (receta agronómica, remitos)" />
      </div>

      <div className="firmas solo-imprimir">
        <div>Firma responsable</div>
        <div>Firma operario / contratista</div>
      </div>
    </div>
  );
}

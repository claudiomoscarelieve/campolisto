import { useEffect, useState, type FormEvent } from "react";
import { TIPOS_SIEMBRA, type TipoSiembra } from "@campolisto/shared";
import { api, type Campania, type CultivoLote } from "../api";

export const NOMBRE_SIEMBRA: Record<TipoSiembra, string> = { primera: "1ra", segunda: "2da", tardio: "Tardío" };
const CULTIVOS_COMUNES = ["Soja", "Maíz", "Trigo", "Girasol", "Sorgo", "Cebada", "Maní", "Alfalfa"];

function campaniaVigente(campanias: Campania[]) {
  const hoy = new Date().toISOString().slice(0, 10);
  return campanias.find((c) => c.fecha_inicio <= hoy && hoy <= c.fecha_fin) ?? campanias[campanias.length - 1];
}

const numero = (s: string) => {
  const n = Number(s.replace(",", "."));
  return s.trim() && Number.isFinite(n) ? n : null;
};

/** Cultivos de un lote en una campaña: permite cargar trigo de 1ra y soja de 2da en el mismo lote. */
export function CultivosLote({ loteId, puedeEditar }: { loteId: string; puedeEditar: boolean }) {
  const [campanias, setCampanias] = useState<Campania[]>([]);
  const [campaniaId, setCampaniaId] = useState<string>("");
  const [cultivos, setCultivos] = useState<CultivoLote[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ cultivo: "", siembra: "primera" as TipoSiembra, variedad: "", fecha_siembra: "", rinde: "", precio: "" });

  useEffect(() => {
    api.campanias().then((c) => {
      setCampanias(c);
      setCampaniaId(campaniaVigente(c)?.id ?? "");
    });
  }, []);

  const cargar = () => {
    if (!campaniaId) return;
    api.cultivos({ campania_id: campaniaId, lote_id: loteId }).then(setCultivos).catch((e) => setError(e.message));
  };
  useEffect(cargar, [campaniaId, loteId]);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.crearCultivo({
        campania_id: campaniaId,
        lote_id: loteId,
        cultivo: f.cultivo.trim(),
        siembra: f.siembra,
        variedad: f.variedad.trim() || null,
        fecha_siembra: f.fecha_siembra || null,
        superficie_ha: null,
        rendimiento_estimado_t_ha: numero(f.rinde),
        rendimiento_real_t_ha: null,
        precio_esperado_usd_t: numero(f.precio),
      });
      setF({ cultivo: "", siembra: "primera", variedad: "", fecha_siembra: "", rinde: "", precio: "" });
      setAgregando(false);
      cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!campanias.length) return <p className="tenue">Creá una campaña (pestaña Campañas) para cargar los cultivos del lote.</p>;

  return (
    <div className="subseccion">
      <div className="fila-titulo">
        <h4>Cultivos</h4>
        <select value={campaniaId} onChange={(e) => setCampaniaId(e.target.value)} aria-label="Campaña">
          {campanias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      {cultivos.length === 0 && <p className="tenue">Sin cultivos en esta campaña.</p>}
      <ul className="lista-simple">
        {cultivos.map((c) => (
          <li key={c.id}>
            <span>
              <b>{c.cultivo}</b> {NOMBRE_SIEMBRA[c.siembra]}
              {c.variedad && ` · ${c.variedad}`}
              {c.rendimiento_estimado_t_ha != null && ` · ${c.rendimiento_estimado_t_ha} t/ha est.`}
              {c.rendimiento_real_t_ha != null && <b> · {c.rendimiento_real_t_ha} t/ha real</b>}
            </span>
            {puedeEditar && (
              <button
                type="button"
                className="enlace"
                onClick={async () => {
                  const v = window.prompt(`Rinde real de ${c.cultivo} (t/ha)`, c.rendimiento_real_t_ha?.toString() ?? "");
                  if (v === null) return;
                  try {
                    await api.editarCultivo({ ...c, rendimiento_real_t_ha: numero(v) });
                    cargar();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Rinde real
              </button>
            )}
            {puedeEditar && (
              <button
                type="button"
                className="enlace peligro"
                onClick={async () => {
                  if (!window.confirm(`¿Quitar ${c.cultivo} de este lote?`)) return;
                  await api.borrarCultivo(c.id).catch((e) => setError(e.message));
                  cargar();
                }}
              >
                Quitar
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="error">{error}</p>}
      {puedeEditar && !agregando && (
        <button type="button" onClick={() => setAgregando(true)}>
          + Agregar cultivo
        </button>
      )}
      {agregando && (
        <form className="formulario-compacto" onSubmit={agregar}>
          <label>
            Cultivo
            <input list="cultivos-comunes" value={f.cultivo} onChange={(e) => setF({ ...f, cultivo: e.target.value })} required />
            <datalist id="cultivos-comunes">
              {CULTIVOS_COMUNES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Siembra
            <select value={f.siembra} onChange={(e) => setF({ ...f, siembra: e.target.value as TipoSiembra })}>
              {TIPOS_SIEMBRA.map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_SIEMBRA[t]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Variedad / híbrido
            <input value={f.variedad} onChange={(e) => setF({ ...f, variedad: e.target.value })} />
          </label>
          <label>
            Fecha de siembra
            <input type="date" value={f.fecha_siembra} onChange={(e) => setF({ ...f, fecha_siembra: e.target.value })} />
          </label>
          <label>
            Rinde estimado (t/ha)
            <input value={f.rinde} onChange={(e) => setF({ ...f, rinde: e.target.value })} inputMode="decimal" />
          </label>
          <label>
            Precio esperado (USD/t)
            <input value={f.precio} onChange={(e) => setF({ ...f, precio: e.target.value })} inputMode="decimal" />
          </label>
          <div className="acciones">
            <button className="primario">Agregar</button>
            <button type="button" onClick={() => setAgregando(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

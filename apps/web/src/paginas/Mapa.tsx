import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { Polygon } from "geojson";
import type { PoligonoGeoJSON } from "@campolisto/shared";
import { api, type Establecimiento, type Lote } from "../api";
import { MapaLotes, type ModoMapa } from "../componentes/MapaLotes";
import { ImportarArchivo, type FilaImportacion } from "../componentes/ImportarArchivo";
import { CultivosLote } from "../componentes/CultivosLote";
import { FichaLote } from "./FichaLote";
import { CONDICIONES_LOTE, type CondicionLote } from "@campolisto/shared";
import { formatoHa, hectareas } from "../geo";

type Panel =
  | { tipo: "lista" }
  | { tipo: "nuevo-campo" }
  | { tipo: "dibujar"; loteId?: string } // loteId: dibujar el contorno de un lote que no tiene
  | { tipo: "nuevo-lote"; geometria: Polygon | null }
  | { tipo: "detalle"; loteId: string; editandoContorno: boolean }
  | { tipo: "importar" };

/** Si el lote es un solo polígono, devuelve ese polígono (para poder editarlo). */
function poligonoSimple(g: PoligonoGeoJSON | null): Polygon | null {
  if (!g) return null;
  if (g.type === "Polygon") return g as Polygon;
  return g.coordinates.length === 1 ? ({ type: "Polygon", coordinates: g.coordinates[0] } as Polygon) : null;
}

export function Mapa({ puedeEditar }: { puedeEditar: boolean }) {
  const [establecimientos, setEstablecimientos] = useState<Establecimiento[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [campoId, setCampoId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>({ tipo: "lista" });
  const [geometria, setGeometria] = useState<Polygon | null>(null);
  const [filasImportacion, setFilasImportacion] = useState<FilaImportacion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  const [fichaDe, setFichaDe] = useState<string | null>(null);
  const [encuadre, setEncuadre] = useState<{ clave: string; geometrias: PoligonoGeoJSON[] } | undefined>();

  const recargar = useCallback(async () => {
    const [e, l] = await Promise.all([api.establecimientos(), api.lotes()]);
    setEstablecimientos(e);
    setLotes(l);
    return { e, l };
  }, []);

  useEffect(() => {
    recargar()
      .then(({ e, l }) => {
        const primero = e[0]?.id ?? null;
        setCampoId(primero);
        if (!e.length) setPanel({ tipo: "nuevo-campo" });
        const geoms = l.filter((x) => x.establecimiento_id === primero && x.geometria).map((x) => x.geometria!);
        setEncuadre({ clave: `inicio-${primero}`, geometrias: geoms });
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setCargado(true));
  }, [recargar]);

  const campo = establecimientos.find((e) => e.id === campoId) ?? null;
  const lotesCampo = useMemo(
    () => lotes.filter((l) => l.establecimiento_id === campoId).sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true })),
    [lotes, campoId],
  );
  const totalHa = lotesCampo.reduce((a, l) => a + (l.superficie_ha ?? 0), 0);
  const loteSel = panel.tipo === "detalle" ? lotes.find((l) => l.id === panel.loteId) ?? null : null;

  function elegirCampo(id: string) {
    setCampoId(id);
    setPanel({ tipo: "lista" });
    setEncuadre({ clave: `campo-${id}-${Date.now()}`, geometrias: lotes.filter((l) => l.establecimiento_id === id && l.geometria).map((l) => l.geometria!) });
  }

  function volverALista() {
    setPanel({ tipo: "lista" });
    setGeometria(null);
    setFilasImportacion([]);
    setError(null);
  }

  async function ejecutar(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const modoMapa: ModoMapa =
    panel.tipo === "dibujar" ? "dibujar" : panel.tipo === "detalle" && panel.editandoContorno ? "editar" : "ver";

  // Al terminar de dibujar se pasa al formulario (o se guarda el contorno del lote existente)
  function alDibujar(g: Polygon | null) {
    setGeometria(g);
    if (panel.tipo === "dibujar" && g) {
      if (panel.loteId) {
        const l = lotes.find((x) => x.id === panel.loteId);
        if (!l) return;
        ejecutar(async () => {
          await api.editarLote(l.id, {
            establecimiento_id: l.establecimiento_id,
            nombre: l.nombre,
            geometria: g as PoligonoGeoJSON,
            superficie_manual_ha: l.superficie_manual_ha,
            propietario: l.propietario,
            condicion: l.condicion,
          });
          await recargar();
          setPanel({ tipo: "detalle", loteId: l.id, editandoContorno: false });
          setGeometria(null);
        });
      } else {
        setPanel({ tipo: "nuevo-lote", geometria: g });
      }
    }
  }

  if (!cargado) return <div className="cargando">Cargando…</div>;
  if (fichaDe) return <FichaLote loteId={fichaDe} onCerrar={() => setFichaDe(null)} />;

  return (
    <div className="mapa-pagina">
      <aside className="panel">
        <div className="panel-seccion">
          <label>
            Campo
            <select value={campoId ?? ""} onChange={(e) => elegirCampo(e.target.value)} disabled={!establecimientos.length}>
              {!establecimientos.length && <option value="">Sin campos</option>}
              {establecimientos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
          {puedeEditar && panel.tipo !== "nuevo-campo" && (
            <button className="enlace" onClick={() => setPanel({ tipo: "nuevo-campo" })}>
              + Nuevo campo
            </button>
          )}
        </div>

        {error && <p className="error">{error}</p>}

        {panel.tipo === "nuevo-campo" && (
          <NuevoCampo
            puedeCancelar={establecimientos.length > 0}
            onCancelar={volverALista}
            onCrear={(d) =>
              ejecutar(async () => {
                const nuevo = await api.crearEstablecimiento(d);
                await recargar();
                setCampoId(nuevo.id);
                setPanel({ tipo: "lista" });
              })
            }
          />
        )}

        {panel.tipo === "lista" && campo && (
          <div className="panel-seccion">
            <h3>
              Lotes de {campo.nombre} <span className="tenue">· {formatoHa(totalHa)}</span>
            </h3>
            {puedeEditar && (
              <div className="acciones">
                <button className="primario" onClick={() => setPanel({ tipo: "dibujar" })}>
                  Dibujar lote
                </button>
                <button onClick={() => setPanel({ tipo: "importar" })}>Importar KML</button>
                <button onClick={() => setPanel({ tipo: "nuevo-lote", geometria: null })}>Sin mapa</button>
              </div>
            )}
            {lotesCampo.length === 0 && <p className="tenue">Todavía no hay lotes. Dibujalos sobre la imagen satelital o importá un KML.</p>}
            <ul className="lista-lotes">
              {lotesCampo.map((l) => (
                <li key={l.id}>
                  <button className="fila" onClick={() => setPanel({ tipo: "detalle", loteId: l.id, editandoContorno: false })}>
                    <span>{l.nombre}</span>
                    <span className="tenue">
                      {formatoHa(l.superficie_ha)}
                      {!l.geometria && " · sin mapa"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {panel.tipo === "dibujar" && (
          <div className="panel-seccion">
            <h3>{panel.loteId ? "Dibujar contorno" : "Nuevo lote"}</h3>
            <p className="tenue">Marcá las esquinas del lote sobre el mapa.</p>
            <button onClick={() => (panel.loteId ? setPanel({ tipo: "detalle", loteId: panel.loteId, editandoContorno: false }) : volverALista())}>Cancelar</button>
          </div>
        )}

        {panel.tipo === "nuevo-lote" && campo && (
          <NuevoLote
            geometria={panel.geometria}
            onCancelar={volverALista}
            onGuardar={(nombre, sup) =>
              ejecutar(async () => {
                const l = await api.crearLote({
                  establecimiento_id: campo.id,
                  nombre,
                  geometria: (panel.geometria as PoligonoGeoJSON | null) ?? null,
                  superficie_manual_ha: panel.geometria ? null : sup,
                });
                await recargar();
                setGeometria(null);
                setPanel({ tipo: "detalle", loteId: l.id, editandoContorno: false });
              })
            }
          />
        )}

        {panel.tipo === "detalle" && loteSel && (
          <DetalleLote
            key={loteSel.id + (panel.editandoContorno ? "-ed" : "")}
            lote={loteSel}
            puedeEditar={puedeEditar}
            editandoContorno={panel.editandoContorno}
            geometriaEditada={geometria}
            onVolver={volverALista}
            onVerFicha={() => setFichaDe(loteSel.id)}
            onEditarContorno={() => {
              setGeometria(null);
              setPanel({ tipo: "detalle", loteId: loteSel.id, editandoContorno: true });
            }}
            onDibujarContorno={() => setPanel({ tipo: "dibujar", loteId: loteSel.id })}
            onCancelarContorno={() => {
              setGeometria(null);
              setPanel({ tipo: "detalle", loteId: loteSel.id, editandoContorno: false });
            }}
            onGuardar={(cambios) =>
              ejecutar(async () => {
                await api.editarLote(loteSel.id, {
                  establecimiento_id: loteSel.establecimiento_id,
                  nombre: cambios.nombre,
                  geometria: (cambios.geometria ?? loteSel.geometria) as PoligonoGeoJSON | null,
                  superficie_manual_ha: cambios.superficieManual,
                  propietario: cambios.propietario,
                  condicion: cambios.condicion,
                });
                await recargar();
                setGeometria(null);
                setPanel({ tipo: "detalle", loteId: loteSel.id, editandoContorno: false });
              })
            }
            onBorrar={() =>
              ejecutar(async () => {
                if (!window.confirm(`¿Borrar el lote "${loteSel.nombre}"? Sus labores quedan en el historial.`)) return;
                await api.borrarLote(loteSel.id);
                await recargar();
                volverALista();
              })
            }
          />
        )}

        {panel.tipo === "importar" && campo && (
          <ImportarArchivo
            filas={filasImportacion}
            onFilas={(f) => {
              setFilasImportacion(f);
              if (f.length) setEncuadre({ clave: `importar-${Date.now()}`, geometrias: f.map((x) => x.geometria) });
            }}
            nombreCampo={campo.nombre}
            onCancelar={volverALista}
            onImportar={async () => {
              const elegidas = filasImportacion.filter((f) => f.incluir);
              const errores: string[] = [];
              for (const f of elegidas) {
                try {
                  await api.crearLote({ establecimiento_id: campo.id, nombre: f.nombre.trim(), geometria: f.geometria });
                } catch (e) {
                  errores.push(`${f.nombre}: ${(e as Error).message}`);
                }
              }
              const { l } = await recargar();
              setEncuadre({ clave: `importado-${Date.now()}`, geometrias: l.filter((x) => x.establecimiento_id === campo.id && x.geometria).map((x) => x.geometria!) });
              if (errores.length) throw new Error(`No se pudieron importar ${errores.length}: ${errores.join("; ")}`);
              volverALista();
            }}
          />
        )}
      </aside>

      <MapaLotes
        lotes={lotesCampo}
        seleccionado={loteSel?.id ?? null}
        onSeleccionar={(id) => id && setPanel({ tipo: "detalle", loteId: id, editandoContorno: false })}
        modo={modoMapa}
        geometriaEdicion={panel.tipo === "detalle" && panel.editandoContorno ? poligonoSimple(loteSel?.geometria ?? null) : null}
        onGeometria={alDibujar}
        vistaPrevia={panel.tipo === "importar" ? filasImportacion.filter((f) => f.incluir).map((f) => f.geometria) : panel.tipo === "nuevo-lote" && panel.geometria ? [panel.geometria as PoligonoGeoJSON] : undefined}
        encuadrar={encuadre}
      />
    </div>
  );
}

function NuevoCampo({ onCrear, onCancelar, puedeCancelar }: { onCrear: (d: { nombre: string; localidad: string | null; provincia: string | null }) => void; onCancelar: () => void; puedeCancelar: boolean }) {
  const [nombre, setNombre] = useState("");
  const [localidad, setLocalidad] = useState("");
  const [provincia, setProvincia] = useState("");
  function enviar(e: FormEvent) {
    e.preventDefault();
    onCrear({ nombre: nombre.trim(), localidad: localidad.trim() || null, provincia: provincia.trim() || null });
  }
  return (
    <form className="panel-seccion" onSubmit={enviar}>
      <h3>Nuevo campo</h3>
      {!puedeCancelar && <p className="tenue">Empezá cargando tu primer campo (establecimiento).</p>}
      <label>
        Nombre
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} required placeholder="Ej: La Aurora" />
      </label>
      <label>
        Localidad
        <input value={localidad} onChange={(e) => setLocalidad(e.target.value)} />
      </label>
      <label>
        Provincia
        <input value={provincia} onChange={(e) => setProvincia(e.target.value)} />
      </label>
      <div className="acciones">
        <button className="primario">Crear campo</button>
        {puedeCancelar && (
          <button type="button" onClick={onCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

function NuevoLote({ geometria, onGuardar, onCancelar }: { geometria: Polygon | null; onGuardar: (nombre: string, superficie: number | null) => void; onCancelar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [sup, setSup] = useState("");
  function enviar(e: FormEvent) {
    e.preventDefault();
    const n = Number(sup.replace(",", "."));
    onGuardar(nombre.trim(), geometria ? null : Number.isFinite(n) && n > 0 ? n : null);
  }
  return (
    <form className="panel-seccion" onSubmit={enviar}>
      <h3>Nuevo lote</h3>
      {geometria ? (
        <p className="tenue">Contorno dibujado: {formatoHa(hectareas(geometria))} aprox.</p>
      ) : (
        <p className="tenue">Lote sin contorno: cargá la superficie a mano. Podés dibujarlo después.</p>
      )}
      <label>
        Nombre del lote
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus placeholder="Ej: Lote 4 - El Bajo" />
      </label>
      {!geometria && (
        <label>
          Superficie (ha)
          <input value={sup} onChange={(e) => setSup(e.target.value)} inputMode="decimal" required />
        </label>
      )}
      <div className="acciones">
        <button className="primario">Guardar lote</button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function DetalleLote(props: {
  lote: Lote;
  puedeEditar: boolean;
  editandoContorno: boolean;
  geometriaEditada: Polygon | null;
  onVolver: () => void;
  onVerFicha: () => void;
  onEditarContorno: () => void;
  onDibujarContorno: () => void;
  onCancelarContorno: () => void;
  onGuardar: (c: { nombre: string; geometria: Polygon | null; superficieManual: number | null; propietario: string | null; condicion: CondicionLote }) => void;
  onBorrar: () => void;
}) {
  const { lote, puedeEditar, editandoContorno, geometriaEditada } = props;
  const [nombre, setNombre] = useState(lote.nombre);
  const [sup, setSup] = useState(lote.superficie_manual_ha?.toString() ?? "");
  const [propietario, setPropietario] = useState(lote.propietario ?? "");
  const [condicion, setCondicion] = useState<CondicionLote>(lote.condicion ?? "propio");
  const editable = poligonoSimple(lote.geometria) !== null;
  const supPrevia = geometriaEditada ? hectareas(geometriaEditada) : null;

  function guardar(e: FormEvent) {
    e.preventDefault();
    const n = Number(sup.replace(",", "."));
    props.onGuardar({
      nombre: nombre.trim(),
      geometria: editandoContorno ? geometriaEditada : null,
      superficieManual: sup.trim() && Number.isFinite(n) && n > 0 ? n : null,
      propietario: propietario.trim() || null,
      condicion,
    });
  }

  return (
    <div className="panel-seccion">
    <form className="columna" onSubmit={guardar}>
      <button type="button" className="enlace" onClick={props.onVolver}>
        ← Volver a la lista
      </button>
      <div className="fila-titulo">
        <h3>{lote.nombre}</h3>
        <button type="button" onClick={props.onVerFicha}>
          Ver ficha
        </button>
      </div>
      <dl className="datos">
        <dt>Superficie</dt>
        <dd>{formatoHa(lote.superficie_ha)}</dd>
        <dt>Origen</dt>
        <dd>{lote.superficie_calc_ha != null ? "Calculada del contorno" : "Cargada a mano"}</dd>
        <dt>Tenencia</dt>
        <dd>
          {NOMBRE_CONDICION[lote.condicion ?? "propio"]}
          {lote.propietario ? ` · ${lote.propietario}` : ""}
        </dd>
      </dl>

      {puedeEditar && (
        <>
          <label>
            Nombre
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          </label>
          {!lote.geometria && (
            <label>
              Superficie (ha)
              <input value={sup} onChange={(e) => setSup(e.target.value)} inputMode="decimal" />
            </label>
          )}
          <div className="dos-columnas">
            <label>
              Condición
              <select value={condicion} onChange={(e) => setCondicion(e.target.value as CondicionLote)}>
                {CONDICIONES_LOTE.map((c) => (
                  <option key={c} value={c}>
                    {NOMBRE_CONDICION[c]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Propietario
              <input value={propietario} onChange={(e) => setPropietario(e.target.value)} placeholder={condicion === "propio" ? "Opcional" : "Dueño del campo"} />
            </label>
          </div>

          {editandoContorno ? (
            <p className="aviso">
              Editando contorno{supPrevia != null ? `: ${formatoHa(supPrevia)} aprox.` : ". Mové un vértice para empezar."}
            </p>
          ) : lote.geometria ? (
            editable ? (
              <button type="button" onClick={props.onEditarContorno}>
                Editar contorno
              </button>
            ) : (
              <p className="tenue">Este lote tiene varias partes; para cambiar el contorno, volvé a importarlo.</p>
            )
          ) : (
            <button type="button" onClick={props.onDibujarContorno}>
              Dibujar contorno en el mapa
            </button>
          )}

          <div className="acciones">
            <button className="primario" disabled={editandoContorno && !geometriaEditada && nombre === lote.nombre}>
              Guardar cambios
            </button>
            {editandoContorno && (
              <button type="button" onClick={props.onCancelarContorno}>
                Cancelar edición
              </button>
            )}
            {!editandoContorno && (
              <button type="button" className="peligro" onClick={props.onBorrar}>
                Borrar lote
              </button>
            )}
          </div>
        </>
      )}
    </form>
      {!editandoContorno && <CultivosLote loteId={lote.id} puedeEditar={puedeEditar} />}
    </div>
  );
}

const NOMBRE_CONDICION: Record<CondicionLote, string> = {
  propio: "Propio",
  arrendado: "Arrendado",
  aparceria: "Aparcería",
  otro: "Otro",
};

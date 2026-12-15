import { useEffect, useState, type FormEvent } from "react";
import { TIPOS_INSUMO, UNIDADES } from "@campolisto/shared";
import { api, type Insumo } from "../api";

const NOMBRE_TIPO: Record<string, string> = {
  semilla: "Semilla",
  fertilizante: "Fertilizante",
  fitosanitario: "Fitosanitario",
  combustible: "Combustible",
  otro: "Otro",
};

const vacio = { nombre: "", tipo: "fitosanitario", unidad: "l", precio: "" };

export function Insumos({ puedeEditar }: { puedeEditar: boolean }) {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [form, setForm] = useState(vacio);
  const [editando, setEditando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = () => api.insumos().then(setInsumos).catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
  }, []);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const precio = Number(form.precio.replace(",", "."));
    const datos = { nombre: form.nombre.trim(), tipo: form.tipo, unidad: form.unidad, precio_usd: form.precio.trim() && Number.isFinite(precio) ? precio : null };
    try {
      if (editando) await api.editarInsumo(editando, datos);
      else await api.crearInsumo(datos);
      setForm(vacio);
      setEditando(null);
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="pagina">
      <h2>Insumos</h2>
      <p className="tenue">Los precios en USD por unidad se usan para calcular el costo de cada labor y el margen bruto.</p>
      {error && <p className="error">{error}</p>}
      <table className="tabla">
        <thead>
          <tr>
            <th>Insumo</th>
            <th>Tipo</th>
            <th>Unidad</th>
            <th className="num">Precio USD</th>
            <th className="num" title="Promedio ponderado de los ingresos de stock">Costo prom. USD</th>
            {puedeEditar && <th />}
          </tr>
        </thead>
        <tbody>
          {insumos.map((i) => (
            <tr key={i.id}>
              <td>{i.nombre}</td>
              <td>{NOMBRE_TIPO[i.tipo] ?? i.tipo}</td>
              <td>{i.unidad}</td>
              <td className="num">{i.precio_usd != null ? i.precio_usd.toLocaleString("es-AR", { minimumFractionDigits: 2 }) : "—"}</td>
              <td className="num">{i.costo_promedio_usd != null ? i.costo_promedio_usd.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : "—"}</td>
              {puedeEditar && (
                <td className="num">
                  <button
                    className="enlace"
                    onClick={() => {
                      setEditando(i.id);
                      setForm({ nombre: i.nombre, tipo: i.tipo, unidad: i.unidad, precio: i.precio_usd?.toString() ?? "" });
                    }}
                  >
                    Editar
                  </button>{" "}
                  <button
                    className="enlace peligro"
                    onClick={async () => {
                      if (!window.confirm(`¿Borrar ${i.nombre}?`)) return;
                      await api.borrarInsumo(i.id).catch((e) => setError(e.message));
                      cargar();
                    }}
                  >
                    Borrar
                  </button>
                </td>
              )}
            </tr>
          ))}
          {insumos.length === 0 && (
            <tr>
              <td colSpan={6} className="tenue">
                No hay insumos cargados.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {puedeEditar && (
        <form className="tarjeta formulario-linea" onSubmit={guardar}>
          <label>
            Nombre
            <input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required placeholder="Ej: Glifosato 66%" />
          </label>
          <label>
            Tipo
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_INSUMO.map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_TIPO[t]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Unidad
            <select value={form.unidad} onChange={(e) => setForm({ ...form, unidad: e.target.value })}>
              {UNIDADES.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
          <label>
            Precio USD
            <input value={form.precio} onChange={(e) => setForm({ ...form, precio: e.target.value })} inputMode="decimal" />
          </label>
          <button className="primario">{editando ? "Guardar" : "Agregar insumo"}</button>
          {editando && (
            <button
              type="button"
              onClick={() => {
                setEditando(null);
                setForm(vacio);
              }}
            >
              Cancelar
            </button>
          )}
        </form>
      )}
    </div>
  );
}

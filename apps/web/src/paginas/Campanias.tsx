import { useEffect, useState, type FormEvent } from "react";
import { api, type Campania } from "../api";

/** Propone la campaña que corresponde a hoy (julio a junio). */
function campaniaSugerida() {
  const hoy = new Date();
  const inicio = hoy.getMonth() >= 6 ? hoy.getFullYear() : hoy.getFullYear() - 1;
  return { nombre: `${inicio}/${String(inicio + 1).slice(2)}`, fecha_inicio: `${inicio}-07-01`, fecha_fin: `${inicio + 1}-06-30` };
}

export function Campanias({ puedeEditar }: { puedeEditar: boolean }) {
  const [campanias, setCampanias] = useState<Campania[]>([]);
  const [form, setForm] = useState(campaniaSugerida);
  const [error, setError] = useState<string | null>(null);

  const cargar = () => api.campanias().then(setCampanias).catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
  }, []);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.crearCampania(form);
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="pagina">
      <h2>Campañas</h2>
      {error && <p className="error">{error}</p>}
      <table className="tabla">
        <thead>
          <tr>
            <th>Campaña</th>
            <th>Desde</th>
            <th>Hasta</th>
            {puedeEditar && <th />}
          </tr>
        </thead>
        <tbody>
          {campanias.map((c) => (
            <tr key={c.id}>
              <td>{c.nombre}</td>
              <td>{c.fecha_inicio}</td>
              <td>{c.fecha_fin}</td>
              {puedeEditar && (
                <td className="num">
                  <button
                    className="enlace peligro"
                    onClick={async () => {
                      if (!window.confirm(`¿Borrar la campaña ${c.nombre}?`)) return;
                      await api.borrarCampania(c.id).catch((e) => setError(e.message));
                      cargar();
                    }}
                  >
                    Borrar
                  </button>
                </td>
              )}
            </tr>
          ))}
          {campanias.length === 0 && (
            <tr>
              <td colSpan={4} className="tenue">
                No hay campañas.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {puedeEditar && (
        <form className="tarjeta formulario-linea" onSubmit={crear}>
          <label>
            Nombre
            <input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
          </label>
          <label>
            Desde
            <input type="date" value={form.fecha_inicio} onChange={(e) => setForm({ ...form, fecha_inicio: e.target.value })} required />
          </label>
          <label>
            Hasta
            <input type="date" value={form.fecha_fin} onChange={(e) => setForm({ ...form, fecha_fin: e.target.value })} required />
          </label>
          <button className="primario">Agregar campaña</button>
        </form>
      )}
    </div>
  );
}

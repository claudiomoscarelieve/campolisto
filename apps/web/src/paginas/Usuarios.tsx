import { useEffect, useState, type FormEvent } from "react";
import type { Rol } from "@campolisto/shared";
import { api, type UsuarioEmpresa } from "../api";

const ROLES: { valor: Rol; texto: string; ayuda: string }[] = [
  { valor: "encargado", texto: "Encargado", ayuda: "Administra campos, lotes, campañas e insumos" },
  { valor: "operario", texto: "Operario", ayuda: "Carga labores y lluvias desde el celular" },
  { valor: "asesor", texto: "Asesor", ayuda: "Agrónomo o contador: solo consulta" },
  { valor: "dueno", texto: "Dueño", ayuda: "Todo, incluido dar de alta usuarios" },
];

export function Usuarios() {
  const [usuarios, setUsuarios] = useState<UsuarioEmpresa[]>([]);
  const [form, setForm] = useState({ nombre: "", email: "", password: "", rol: "operario" as Rol });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const cargar = () => api.usuarios().then(setUsuarios).catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
  }, []);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(null);
    try {
      await api.crearUsuario(form);
      setOk(`Listo. ${form.nombre} ya puede ingresar con ${form.email} y la contraseña que cargaste.`);
      setForm({ nombre: "", email: "", password: "", rol: "operario" });
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="pagina">
      <h2>Usuarios</h2>
      {error && <p className="error">{error}</p>}
      {ok && <p className="aviso">{ok}</p>}
      <table className="tabla">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Email</th>
            <th>Rol</th>
          </tr>
        </thead>
        <tbody>
          {usuarios.map((u) => (
            <tr key={u.id}>
              <td>{u.nombre}</td>
              <td>{u.email}</td>
              <td>{ROLES.find((r) => r.valor === u.rol)?.texto ?? u.rol}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="tarjeta formulario-linea" onSubmit={crear}>
        <label>
          Nombre
          <input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required minLength={2} />
        </label>
        <label>
          Email
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </label>
        <label>
          Contraseña inicial
          <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} autoComplete="new-password" />
        </label>
        <label>
          Rol
          <select value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value as Rol })}>
            {ROLES.map((r) => (
              <option key={r.valor} value={r.valor} title={r.ayuda}>
                {r.texto}
              </option>
            ))}
          </select>
        </label>
        <button className="primario">Agregar usuario</button>
      </form>
      <p className="tenue">{ROLES.find((r) => r.valor === form.rol)?.ayuda}</p>
    </div>
  );
}

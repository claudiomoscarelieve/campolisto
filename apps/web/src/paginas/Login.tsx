import { useState, type FormEvent } from "react";
import { api, type Sesion } from "../api";

export function Login({ onIngreso, aviso }: { onIngreso: (s: Sesion) => void; aviso: string | null }) {
  const [modo, setModo] = useState<"ingreso" | "registro">("ingreso");
  const [empresa, setEmpresa] = useState("");
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    try {
      if (modo === "registro") {
        const r = await api.registro({ empresa, nombre, email, password });
        onIngreso({ token: r.token, usuario_id: r.usuario_id, empresa_id: r.empresa_id, nombre, rol: r.rol });
      } else {
        onIngreso(await api.login(email, password));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="login">
      <form className="tarjeta" onSubmit={enviar}>
        <h1>CampoListo</h1>
        <p className="tenue">{modo === "ingreso" ? "Ingresá para administrar tus campos." : "Creá la cuenta de tu empresa. Vas a ser el usuario dueño."}</p>
        {aviso && <p className="aviso">{aviso}</p>}
        {modo === "registro" && (
          <>
            <label>
              Empresa o productor
              <input value={empresa} onChange={(e) => setEmpresa(e.target.value)} required minLength={2} />
            </label>
            <label>
              Tu nombre
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} required minLength={2} />
            </label>
          </>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={modo === "registro" ? 8 : 1}
            autoComplete={modo === "registro" ? "new-password" : "current-password"}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primario" disabled={cargando}>
          {cargando ? "Un momento…" : modo === "ingreso" ? "Ingresar" : "Crear cuenta"}
        </button>
        <button type="button" className="enlace" onClick={() => setModo(modo === "ingreso" ? "registro" : "ingreso")}>
          {modo === "ingreso" ? "¿Primera vez? Crear cuenta" : "Ya tengo cuenta"}
        </button>
      </form>
    </div>
  );
}

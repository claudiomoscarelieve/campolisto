import { useEffect, useState } from "react";
import { configurarVencimiento, guardarSesion, leerSesionGuardada, type Sesion } from "./api";
import { Login } from "./paginas/Login";
import { Mapa } from "./paginas/Mapa";
import { Campanias } from "./paginas/Campanias";
import { Insumos } from "./paginas/Insumos";
import { Usuarios } from "./paginas/Usuarios";
import { Stock } from "./paginas/Stock";
import { Ordenes } from "./paginas/Ordenes";
import { Margen } from "./paginas/Margen";

type Seccion = "mapa" | "ordenes" | "stock" | "margen" | "campanias" | "insumos" | "usuarios";

const SECCIONES: { id: Seccion; titulo: string; soloDueno?: boolean }[] = [
  { id: "mapa", titulo: "Campos y lotes" },
  { id: "ordenes", titulo: "Órdenes de trabajo" },
  { id: "stock", titulo: "Stock" },
  { id: "margen", titulo: "Margen bruto" },
  { id: "campanias", titulo: "Campañas" },
  { id: "insumos", titulo: "Insumos" },
  { id: "usuarios", titulo: "Usuarios", soloDueno: true },
];

export function App() {
  const [sesion, setSesion] = useState<Sesion | null>(leerSesionGuardada);
  const [seccion, setSeccion] = useState<Seccion>("mapa");
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    configurarVencimiento(() => {
      guardarSesion(null);
      setSesion(null);
      setAviso("La sesión venció. Volvé a ingresar.");
    });
  }, []);

  if (!sesion) {
    return (
      <Login
        aviso={aviso}
        onIngreso={(s) => {
          guardarSesion(s);
          setSesion(s);
          setAviso(null);
        }}
      />
    );
  }

  const puedeEditar = sesion.rol === "dueno" || sesion.rol === "encargado";

  return (
    <div className="app">
      <header className="barra">
        <strong className="marca">CampoListo</strong>
        <nav>
          {SECCIONES.filter((s) => !s.soloDueno || sesion.rol === "dueno").map((s) => (
            <button key={s.id} className={seccion === s.id ? "pestana activa" : "pestana"} onClick={() => setSeccion(s.id)}>
              {s.titulo}
            </button>
          ))}
        </nav>
        <span className="usuario">
          {sesion.nombre} · {sesion.rol}
          <button
            className="enlace"
            onClick={() => {
              guardarSesion(null);
              setSesion(null);
            }}
          >
            Salir
          </button>
        </span>
      </header>
      <main className="contenido">
        {seccion === "mapa" && <Mapa puedeEditar={puedeEditar} />}
        {seccion === "ordenes" && <Ordenes puedeEditar={puedeEditar} />}
        {seccion === "stock" && <Stock puedeEditar={puedeEditar} />}
        {seccion === "margen" && <Margen />}
        {seccion === "campanias" && <Campanias puedeEditar={puedeEditar} />}
        {seccion === "insumos" && <Insumos puedeEditar={puedeEditar} />}
        {seccion === "usuarios" && <Usuarios />}
      </main>
    </div>
  );
}

import type { PoligonoGeoJSON, Rol } from "@campolisto/shared";

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

export interface Sesion {
  token: string;
  usuario_id: string;
  empresa_id: string;
  nombre: string;
  rol: Rol;
}

export interface Establecimiento {
  id: string;
  nombre: string;
  localidad: string | null;
  provincia: string | null;
}

export interface Lote {
  id: string;
  establecimiento_id: string;
  nombre: string;
  superficie_manual_ha: number | null;
  superficie_calc_ha: number | null;
  superficie_ha: number | null;
  geometria: PoligonoGeoJSON | null;
}

export interface Campania {
  id: string;
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
}

export interface Insumo {
  id: string;
  nombre: string;
  tipo: string;
  unidad: string;
  precio_usd: number | null;
}

export interface UsuarioEmpresa {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
}

export class ErrorApi extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const CLAVE_TOKEN = "campolisto:web:sesion";

export function leerSesionGuardada(): Sesion | null {
  try {
    const s = localStorage.getItem(CLAVE_TOKEN);
    return s ? (JSON.parse(s) as Sesion) : null;
  } catch {
    return null;
  }
}

export function guardarSesion(s: Sesion | null) {
  try {
    if (s) localStorage.setItem(CLAVE_TOKEN, JSON.stringify(s));
    else localStorage.removeItem(CLAVE_TOKEN);
  } catch {
    /* almacenamiento no disponible: la sesión dura lo que la pestaña */
  }
}

let alVencerSesion: (() => void) | null = null;
export function configurarVencimiento(fn: () => void) {
  alVencerSesion = fn;
}

export async function pedir<T>(ruta: string, opciones: { metodo?: string; cuerpo?: unknown; token?: string | null } = {}): Promise<T> {
  const token = opciones.token === undefined ? leerSesionGuardada()?.token : opciones.token;
  let r: Response;
  try {
    r = await fetch(`${API_URL}${ruta}`, {
      method: opciones.metodo ?? "GET",
      headers: {
        ...(opciones.cuerpo !== undefined ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi(0, `No se pudo conectar con el servidor (${API_URL}).`);
  }
  const texto = await r.text();
  const datos = texto ? JSON.parse(texto) : undefined;
  if (!r.ok) {
    if (r.status === 401 && token) alVencerSesion?.();
    const detalle = (datos as { detalles?: { path: string[]; message: string }[] })?.detalles?.[0];
    const mensaje = (datos as { error?: string })?.error ?? `Error ${r.status}`;
    throw new ErrorApi(r.status, detalle ? `${mensaje}: ${detalle.path.join(".")} ${detalle.message}` : mensaje);
  }
  return datos as T;
}

export const api = {
  login: (email: string, password: string) => pedir<Sesion>("/auth/login", { metodo: "POST", cuerpo: { email, password }, token: null }),
  registro: (d: { empresa: string; nombre: string; email: string; password: string }) =>
    pedir<{ token: string; usuario_id: string; empresa_id: string; rol: Rol }>("/auth/registro", { metodo: "POST", cuerpo: d, token: null }),
  yo: () => pedir<{ nombre: string; empresa: string; rol: Rol; email: string }>("/auth/yo"),

  establecimientos: () => pedir<Establecimiento[]>("/establecimientos"),
  crearEstablecimiento: (d: Omit<Establecimiento, "id">) => pedir<Establecimiento>("/establecimientos", { metodo: "POST", cuerpo: d }),
  editarEstablecimiento: (id: string, d: Omit<Establecimiento, "id">) => pedir<Establecimiento>(`/establecimientos/${id}`, { metodo: "PUT", cuerpo: d }),
  borrarEstablecimiento: (id: string) => pedir<void>(`/establecimientos/${id}`, { metodo: "DELETE" }),

  lotes: () => pedir<Lote[]>("/lotes"),
  crearLote: (d: { establecimiento_id: string; nombre: string; geometria?: PoligonoGeoJSON | null; superficie_manual_ha?: number | null }) =>
    pedir<Lote>("/lotes", { metodo: "POST", cuerpo: d }),
  editarLote: (id: string, d: { establecimiento_id: string; nombre: string; geometria?: PoligonoGeoJSON | null; superficie_manual_ha?: number | null }) =>
    pedir<Lote>(`/lotes/${id}`, { metodo: "PUT", cuerpo: d }),
  borrarLote: (id: string) => pedir<void>(`/lotes/${id}`, { metodo: "DELETE" }),

  campanias: () => pedir<Campania[]>("/campanias"),
  crearCampania: (d: Omit<Campania, "id">) => pedir<Campania>("/campanias", { metodo: "POST", cuerpo: d }),
  borrarCampania: (id: string) => pedir<void>(`/campanias/${id}`, { metodo: "DELETE" }),

  insumos: () => pedir<Insumo[]>("/insumos"),
  crearInsumo: (d: Omit<Insumo, "id">) => pedir<Insumo>("/insumos", { metodo: "POST", cuerpo: d }),
  editarInsumo: (id: string, d: Omit<Insumo, "id">) => pedir<Insumo>(`/insumos/${id}`, { metodo: "PUT", cuerpo: d }),
  borrarInsumo: (id: string) => pedir<void>(`/insumos/${id}`, { metodo: "DELETE" }),

  usuarios: () => pedir<UsuarioEmpresa[]>("/usuarios"),
  crearUsuario: (d: { nombre: string; email: string; password: string; rol: Rol }) => pedir<UsuarioEmpresa>("/usuarios", { metodo: "POST", cuerpo: d }),
};

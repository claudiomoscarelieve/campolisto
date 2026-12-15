import type { ArchivoInfo, CondicionLote, EntidadArchivo, EstadoOrden, Hallazgo, OrdenTrabajoInput, PoligonoGeoJSON, Rol, SaldoStock, TipoLabor, TipoSiembra } from "@campolisto/shared";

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
  propietario: string | null;
  condicion: CondicionLote;
}

export interface DatosLote {
  establecimiento_id: string;
  nombre: string;
  geometria?: PoligonoGeoJSON | null;
  superficie_manual_ha?: number | null;
  propietario?: string | null;
  condicion?: CondicionLote;
}

export interface CultivoLote {
  id: string;
  campania_id: string;
  lote_id: string;
  cultivo: string;
  siembra: TipoSiembra;
  variedad: string | null;
  fecha_siembra: string | null;
  superficie_ha: number | null;
  rendimiento_estimado_t_ha: number | null;
  rendimiento_real_t_ha: number | null;
  precio_esperado_usd_t: number | null;
}

export interface Deposito {
  id: string;
  nombre: string;
  establecimiento_id: string | null;
}

export interface MovimientoStock {
  id: string;
  grupo_id: string;
  tipo: "ingreso" | "consumo" | "transferencia" | "ajuste";
  fecha: string;
  cantidad: number;
  precio_usd: number | null;
  proveedor: string | null;
  comprobante: string | null;
  observaciones: string | null;
  insumo: string;
  unidad: string;
  deposito: string;
  cargado_por: string | null;
}

export interface OrdenTrabajo {
  id: string;
  numero: number;
  tipo: TipoLabor;
  fecha: string;
  campania_id: string | null;
  campania: string | null;
  deposito_id: string | null;
  deposito: string | null;
  contratista: string | null;
  costo_usd_ha: number | null;
  instrucciones: string | null;
  anulada: boolean;
  creado_por: string | null;
  estado: EstadoOrden;
  superficie_ha: number;
  avance_pct: number;
  lotes: { lote_id: string; lote: string; superficie_ha: number; realizada: boolean; fecha_realizada: string | null }[];
  insumos: { insumo_id: string; insumo: string; unidad: string; dosis_por_ha: number; total: number }[];
  labores?: {
    id: string;
    lote: string;
    fecha: string;
    superficie_ha: number | null;
    cargado_por: string | null;
    insumos: { insumo_id: string; insumo: string; dosis_por_ha: number; unidad: string }[];
  }[];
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
  costo_promedio_usd?: number | null;
}

export interface UsuarioEmpresa {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
}

export interface Monitoreo {
  id: string;
  lote_id: string;
  lote?: string;
  fecha: string;
  estado_fenologico: string | null;
  hallazgos: Hallazgo[];
  observaciones: string | null;
  cargado_por: string | null;
  cantidad_fotos: number;
}

export interface FichaLote {
  lote: Lote & { establecimiento: string };
  campania: Campania;
  cultivos: CultivoLote[];
  labores: {
    id: string;
    tipo: TipoLabor;
    fecha: string;
    contratista: string | null;
    costo_usd_ha: number | null;
    observaciones: string | null;
    orden_numero: number | null;
    cargado_por: string | null;
    superficie_trabajada_ha: number;
    costo_labor_usd: number;
    costo_insumos_usd: number;
    insumos: { insumo: string; unidad: string; dosis_por_ha: number; costo_usd_ha: number }[];
  }[];
  monitoreos: Monitoreo[];
  ordenes: { id: string; numero: number; tipo: TipoLabor; fecha: string; anulada: boolean; realizada: boolean }[];
  lluvias: { meses: { mes: string; mm: number }[]; total_mm: number };
  costos: {
    insumos_usd: number;
    labores_contratistas_usd: number;
    labores_propias_usd: number;
    total_usd: number;
    insumos_usd_ha: number | null;
    labores_contratistas_usd_ha: number | null;
    labores_propias_usd_ha: number | null;
    total_usd_ha: number | null;
  };
}

export interface FilaMargen {
  lote_id: string;
  lote: string;
  establecimiento: string;
  condicion: CondicionLote;
  superficie_ha: number;
  cultivos: string | null;
  precio_ref_usd_t: number | null;
  rinde_t_ha: number | null;
  ingreso_usd: number;
  costo_labores_usd: number;
  costo_insumos_usd: number;
  costo_total_usd: number;
  costo_usd_ha: number | null;
  margen_usd: number;
  margen_usd_ha: number | null;
  margen_qq_ha: number | null;
  rinde_indiferencia_qq_ha: number | null;
}

export interface ReporteMargen {
  lotes: FilaMargen[];
  totales: { superficie_ha: number; costo_total_usd: number; ingreso_usd: number; margen_usd: number; margen_usd_ha: number | null };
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
  crearLote: (d: DatosLote) => pedir<Lote>("/lotes", { metodo: "POST", cuerpo: d }),
  editarLote: (id: string, d: DatosLote) => pedir<Lote>(`/lotes/${id}`, { metodo: "PUT", cuerpo: d }),

  cultivos: (filtro: { campania_id?: string; lote_id?: string }) =>
    pedir<CultivoLote[]>(`/cultivos-lote?${new URLSearchParams(filtro as Record<string, string>)}`),
  crearCultivo: (d: Omit<CultivoLote, "id" | "siembra"> & { siembra: TipoSiembra }) => pedir<CultivoLote>("/cultivos-lote", { metodo: "POST", cuerpo: d }),
  editarCultivo: (c: CultivoLote) => {
    const { id, ...datos } = c;
    return pedir<CultivoLote>(`/cultivos-lote/${id}`, { metodo: "PUT", cuerpo: datos });
  },
  borrarCultivo: (id: string) => pedir<void>(`/cultivos-lote/${id}`, { metodo: "DELETE" }),

  depositos: () => pedir<Deposito[]>("/depositos"),
  crearDeposito: (d: Omit<Deposito, "id">) => pedir<Deposito>("/depositos", { metodo: "POST", cuerpo: d }),
  borrarDeposito: (id: string) => pedir<void>(`/depositos/${id}`, { metodo: "DELETE" }),
  stock: () => pedir<SaldoStock[]>("/stock"),
  movimientos: (filtro: { insumo_id?: string; deposito_id?: string } = {}) =>
    pedir<MovimientoStock[]>(`/stock/movimientos?${new URLSearchParams(filtro as Record<string, string>)}`),
  ingresoStock: (d: { fecha: string; deposito_id: string; proveedor?: string | null; comprobante?: string | null; items: { insumo_id: string; cantidad: number; precio_usd?: number | null }[] }) =>
    pedir<{ grupo_id: string }>("/stock/ingresos", { metodo: "POST", cuerpo: d }),
  transferenciaStock: (d: { fecha: string; origen_id: string; destino_id: string; observaciones?: string | null; items: { insumo_id: string; cantidad: number }[] }) =>
    pedir<{ grupo_id: string }>("/stock/transferencias", { metodo: "POST", cuerpo: d }),
  ajusteStock: (d: { fecha: string; deposito_id: string; insumo_id: string; cantidad: number; observaciones?: string | null }) =>
    pedir<{ grupo_id: string }>("/stock/ajustes", { metodo: "POST", cuerpo: d }),
  anularMovimiento: (grupoId: string) => pedir<void>(`/stock/grupos/${grupoId}`, { metodo: "DELETE" }),

  monitoreos: (filtro: { lote_id?: string; campania_id?: string; tipo?: string } = {}) =>
    pedir<Monitoreo[]>(`/monitoreos?${new URLSearchParams(filtro as Record<string, string>)}`),
  ficha: (loteId: string, campaniaId: string) => pedir<FichaLote>(`/lotes/${loteId}/ficha?campania_id=${campaniaId}`),
  margen: (filtro: { campania_id: string; cultivo?: string; siembra?: string }) =>
    pedir<ReporteMargen>(`/reportes/margen-bruto?${new URLSearchParams(Object.entries(filtro).filter(([, v]) => v) as [string, string][])}`),

  archivos: (entidad: EntidadArchivo, entidadId: string) => pedir<ArchivoInfo[]>(`/archivos?entidad=${entidad}&entidad_id=${entidadId}`),
  borrarArchivo: (id: string) => pedir<void>(`/archivos/${id}`, { metodo: "DELETE" }),
  async subirArchivo(entidad: EntidadArchivo, entidadId: string, archivo: File) {
    const id = crypto.randomUUID();
    const q = new URLSearchParams({ entidad, entidad_id: entidadId, nombre: archivo.name });
    const r = await fetch(`${API_URL}/archivos/${id}?${q}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${leerSesionGuardada()?.token ?? ""}`, "content-type": archivo.type },
      body: archivo,
    });
    if (!r.ok) throw new ErrorApi(r.status, ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${r.status}`);
    return id;
  },
  /** Descarga un adjunto con la sesión y devuelve una URL local (blob:) para mostrarlo. */
  async urlArchivo(id: string) {
    const r = await fetch(`${API_URL}/archivos/${id}`, { headers: { authorization: `Bearer ${leerSesionGuardada()?.token ?? ""}` } });
    if (!r.ok) throw new ErrorApi(r.status, "No se pudo abrir el archivo");
    return URL.createObjectURL(await r.blob());
  },

  ordenes: () => pedir<OrdenTrabajo[]>("/ordenes"),
  orden: (id: string) => pedir<OrdenTrabajo>(`/ordenes/${id}`),
  crearOrden: (d: OrdenTrabajoInput) => pedir<OrdenTrabajo>("/ordenes", { metodo: "POST", cuerpo: d }),
  editarOrden: (id: string, d: OrdenTrabajoInput) => pedir<OrdenTrabajo>(`/ordenes/${id}`, { metodo: "PUT", cuerpo: d }),
  anularOrden: (id: string) => pedir<OrdenTrabajo>(`/ordenes/${id}/anular`, { metodo: "POST" }),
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

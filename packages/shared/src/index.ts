/**
 * Esquemas y tipos compartidos entre la API y la app.
 * Todas las entidades que se cargan desde el campo (offline) usan un `id` UUID
 * generado en el dispositivo, para poder crearlas sin conexión y sincronizarlas después.
 */
import { z } from "zod";

export const ROLES = ["dueno", "encargado", "operario", "asesor"] as const;
export const Rol = z.enum(ROLES);
export type Rol = z.infer<typeof Rol>;

export const TIPOS_LABOR = [
  "siembra",
  "pulverizacion",
  "fertilizacion",
  "cosecha",
  "labranza",
  "monitoreo",
  "otra",
] as const;
export const TipoLabor = z.enum(TIPOS_LABOR);
export type TipoLabor = z.infer<typeof TipoLabor>;

export const TIPOS_INSUMO = ["semilla", "fertilizante", "fitosanitario", "combustible", "otro"] as const;
export const TipoInsumo = z.enum(TIPOS_INSUMO);

export const UNIDADES = ["kg", "l", "bolsa", "unidad", "t"] as const;
export const Unidad = z.enum(UNIDADES);

export const CONDICIONES_LOTE = ["propio", "arrendado", "aparceria", "otro"] as const;
export const CondicionLote = z.enum(CONDICIONES_LOTE);
export type CondicionLote = z.infer<typeof CondicionLote>;

export const TIPOS_SIEMBRA = ["primera", "segunda", "tardio"] as const;
export const TipoSiembra = z.enum(TIPOS_SIEMBRA);
export type TipoSiembra = z.infer<typeof TipoSiembra>;

const uuid = z.string().uuid();
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato AAAA-MM-DD");
const textoOpcional = z.string().max(2000).nullish();

// ---------- Auth ----------
export const RegistroInput = z.object({
  empresa: z.string().min(2).max(120),
  nombre: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(200),
});
export type RegistroInput = z.infer<typeof RegistroInput>;

export const LoginInput = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInput>;

// ---------- Geometría (GeoJSON, WGS84) ----------
const Posicion = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const Anillo = z.array(Posicion).min(4);
export const PoligonoGeoJSON = z.union([
  z.object({ type: z.literal("Polygon"), coordinates: z.array(Anillo).min(1) }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(Anillo).min(1)).min(1) }),
]);
export type PoligonoGeoJSON = z.infer<typeof PoligonoGeoJSON>;

export const PuntoGeoJSON = z.object({ type: z.literal("Point"), coordinates: Posicion });
export type PuntoGeoJSON = z.infer<typeof PuntoGeoJSON>;

// ---------- Entidades ----------
export const EstablecimientoInput = z.object({
  id: uuid.optional(),
  nombre: z.string().min(1).max(120),
  localidad: z.string().max(120).nullish(),
  provincia: z.string().max(120).nullish(),
});
export type EstablecimientoInput = z.infer<typeof EstablecimientoInput>;

export const LoteInput = z.object({
  id: uuid.optional(),
  establecimiento_id: uuid,
  nombre: z.string().min(1).max(120),
  /** Contorno del lote. Si se informa, la superficie se calcula sola. */
  geometria: PoligonoGeoJSON.nullish(),
  /** Superficie cargada a mano (ha), se usa si no hay geometría. */
  superficie_manual_ha: z.number().positive().nullish(),
  propietario: z.string().max(120).nullish(),
  condicion: CondicionLote.optional(),
});
export type LoteInput = z.infer<typeof LoteInput>;

export const CampaniaInput = z.object({
  id: uuid.optional(),
  nombre: z.string().min(1).max(40), // ej: "2026/27"
  fecha_inicio: fecha,
  fecha_fin: fecha,
});
export type CampaniaInput = z.infer<typeof CampaniaInput>;

export const CultivoLoteInput = z.object({
  id: uuid.optional(),
  campania_id: uuid,
  lote_id: uuid,
  cultivo: z.string().min(1).max(60), // soja, maíz, trigo...
  siembra: TipoSiembra.optional(),
  variedad: z.string().max(80).nullish(),
  fecha_siembra: fecha.nullish(),
  superficie_ha: z.number().positive().nullish(),
  rendimiento_estimado_t_ha: z.number().nonnegative().nullish(),
  rendimiento_real_t_ha: z.number().nonnegative().nullish(),
  precio_esperado_usd_t: z.number().nonnegative().nullish(),
});
export type CultivoLoteInput = z.infer<typeof CultivoLoteInput>;

export const InsumoInput = z.object({
  id: uuid.optional(),
  nombre: z.string().min(1).max(120),
  tipo: TipoInsumo,
  unidad: Unidad,
  precio_usd: z.number().nonnegative().nullish(),
});
export type InsumoInput = z.infer<typeof InsumoInput>;

export const LaborInsumo = z.object({
  insumo_id: uuid,
  dosis_por_ha: z.number().nonnegative(),
});
export type LaborInsumo = z.infer<typeof LaborInsumo>;

export const LaborInput = z.object({
  id: uuid,
  lote_id: uuid,
  campania_id: uuid.nullish(),
  tipo: TipoLabor,
  fecha,
  superficie_ha: z.number().positive().nullish(),
  contratista: z.string().max(120).nullish(),
  costo_usd_ha: z.number().nonnegative().nullish(),
  observaciones: textoOpcional,
  ubicacion: PuntoGeoJSON.nullish(),
  insumos: z.array(LaborInsumo).default([]),
  /** Depósito del que salieron los insumos: si se informa, se descuentan del stock. */
  deposito_id: uuid.nullish(),
  /** Orden de trabajo que se está ejecutando, si la hay. */
  orden_id: uuid.nullish(),
  /** Momento en que se modificó en el dispositivo (ISO). Gana el cambio más nuevo. */
  modificado_en: z.string().datetime({ offset: true }),
  eliminado: z.boolean().optional(),
});
export type LaborInput = z.infer<typeof LaborInput>;

export const LluviaInput = z.object({
  id: uuid,
  establecimiento_id: uuid,
  fecha,
  mm: z.number().nonnegative().max(1000),
  observaciones: textoOpcional,
  modificado_en: z.string().datetime({ offset: true }),
  eliminado: z.boolean().optional(),
});
export type LluviaInput = z.infer<typeof LluviaInput>;

// ---------- Monitoreo de cultivos ----------
export const TIPOS_HALLAZGO = ["maleza", "plaga", "enfermedad", "otro"] as const;
export const TipoHallazgo = z.enum(TIPOS_HALLAZGO);
export type TipoHallazgo = z.infer<typeof TipoHallazgo>;
export const INTENSIDADES = ["baja", "media", "alta"] as const;
export const Intensidad = z.enum(INTENSIDADES);
export type Intensidad = z.infer<typeof Intensidad>;

export const Hallazgo = z.object({
  tipo: TipoHallazgo,
  nombre: z.string().min(1).max(80),
  intensidad: Intensidad,
  notas: z.string().max(500).nullish(),
});
export type Hallazgo = z.infer<typeof Hallazgo>;

export const MonitoreoInput = z.object({
  id: uuid,
  lote_id: uuid,
  campania_id: uuid.nullish(),
  fecha,
  estado_fenologico: z.string().max(40).nullish(),
  hallazgos: z.array(Hallazgo).max(50).default([]),
  observaciones: textoOpcional,
  ubicacion: PuntoGeoJSON.nullish(),
  modificado_en: z.string().datetime({ offset: true }),
  eliminado: z.boolean().optional(),
});
export type MonitoreoInput = z.infer<typeof MonitoreoInput>;

// ---------- Archivos adjuntos ----------
export const ENTIDADES_ARCHIVO = ["monitoreo", "labor", "orden"] as const;
export type EntidadArchivo = (typeof ENTIDADES_ARCHIVO)[number];
export const TIPOS_ARCHIVO = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
/** Tamaño máximo de un adjunto (las fotos se comprimen antes en el teléfono). */
export const MAX_ARCHIVO_BYTES = 8 * 1024 * 1024;

export interface ArchivoInfo {
  id: string;
  entidad: EntidadArchivo;
  entidad_id: string;
  nombre: string;
  tipo_mime: string;
  tamano: number;
  creado_en: string;
  creado_por: string | null;
}

// ---------- Stock ----------
export const DepositoInput = z.object({
  id: uuid.optional(),
  nombre: z.string().min(1).max(120),
  establecimiento_id: uuid.nullish(),
});
export type DepositoInput = z.infer<typeof DepositoInput>;

const ItemStock = z.object({
  insumo_id: uuid,
  cantidad: z.number().positive(),
});

/** Ingreso de mercadería (remito o factura de compra). */
export const IngresoStockInput = z.object({
  fecha,
  deposito_id: uuid,
  proveedor: z.string().max(120).nullish(),
  comprobante: z.string().max(60).nullish(),
  observaciones: textoOpcional,
  items: z.array(ItemStock.extend({ precio_usd: z.number().nonnegative().nullish() })).min(1).max(100),
});
export type IngresoStockInput = z.infer<typeof IngresoStockInput>;

export const TransferenciaStockInput = z
  .object({
    fecha,
    origen_id: uuid,
    destino_id: uuid,
    observaciones: textoOpcional,
    items: z.array(ItemStock).min(1).max(100),
  })
  .refine((t) => t.origen_id !== t.destino_id, { message: "El depósito de origen y el de destino deben ser distintos", path: ["destino_id"] });
export type TransferenciaStockInput = z.infer<typeof TransferenciaStockInput>;

/** Ajuste de inventario: cantidad positiva suma, negativa resta. */
export const AjusteStockInput = z.object({
  fecha,
  deposito_id: uuid,
  insumo_id: uuid,
  cantidad: z.number().refine((n) => n !== 0, "La cantidad no puede ser cero"),
  observaciones: textoOpcional,
});
export type AjusteStockInput = z.infer<typeof AjusteStockInput>;

export interface SaldoStock {
  insumo_id: string;
  insumo: string;
  unidad: string;
  deposito_id: string;
  deposito: string;
  cantidad: number;
  costo_unitario_usd: number | null;
  valor_usd: number | null;
}

// ---------- Órdenes de trabajo ----------
export const OrdenTrabajoInput = z.object({
  id: uuid.optional(),
  tipo: TipoLabor,
  fecha,
  campania_id: uuid.nullish(),
  deposito_id: uuid.nullish(),
  contratista: z.string().max(120).nullish(),
  costo_usd_ha: z.number().nonnegative().nullish(),
  instrucciones: textoOpcional,
  lotes: z
    .array(z.object({ lote_id: uuid, superficie_ha: z.number().positive().nullish() }))
    .min(1, "Elegí al menos un lote")
    .max(200),
  insumos: z.array(LaborInsumo).max(50).default([]),
});
export type OrdenTrabajoInput = z.infer<typeof OrdenTrabajoInput>;

export type EstadoOrden = "pendiente" | "en_curso" | "completada" | "anulada";

// ---------- Sincronización ----------
/** Lo que el dispositivo sube: solo lo que se carga en el campo. */
export const SyncPush = z.object({
  labores: z.array(LaborInput).default([]),
  lluvias: z.array(LluviaInput).default([]),
  monitoreos: z.array(MonitoreoInput).default([]),
});
export type SyncPush = z.infer<typeof SyncPush>;

export interface SyncPushResult {
  aceptados: { labores: string[]; lluvias: string[]; monitoreos: string[] };
  /** Registros que el servidor ya tenía más nuevos; el dispositivo debe tomar la versión del servidor. */
  descartados: { labores: string[]; lluvias: string[]; monitoreos: string[] };
  /** Registros inválidos (por ejemplo, un lote que ya no existe). No se reintentan. */
  rechazados: { id: string; tipo: "labor" | "lluvia" | "monitoreo"; motivo: string }[];
}

export interface SyncPull {
  /** Pasar este valor como `desde` en la próxima sincronización. */
  servidor_ahora: string;
  establecimientos: unknown[];
  lotes: unknown[];
  campanias: unknown[];
  cultivos_lote: unknown[];
  insumos: unknown[];
  depositos: unknown[];
  /** Órdenes de trabajo (con lotes, insumos y avance). */
  ordenes: unknown[];
  labores: unknown[];
  lluvias: unknown[];
  monitoreos: unknown[];
  /** Saldo actual completo de stock (no incremental). */
  stock: SaldoStock[];
}

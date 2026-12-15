/** Formas de los datos tal como los guarda la app en el teléfono. */
import type { EntidadArchivo, EstadoOrden, LaborInput, LluviaInput, MonitoreoInput, Rol, SaldoStock, TipoLabor } from "@campolisto/shared";

export interface Sesion {
  token: string;
  usuario_id: string;
  empresa_id: string;
  nombre: string;
  rol: Rol;
}

interface ConMarcas {
  id: string;
  actualizado_en?: string;
  eliminado_en?: string | null;
}

export interface Establecimiento extends ConMarcas {
  nombre: string;
  localidad?: string | null;
  provincia?: string | null;
}

export interface Lote extends ConMarcas {
  establecimiento_id: string;
  nombre: string;
  superficie_ha: number | null;
}

export interface Campania extends ConMarcas {
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
}

export interface CultivoLote extends ConMarcas {
  campania_id: string;
  lote_id: string;
  cultivo: string;
}

export interface Insumo extends ConMarcas {
  nombre: string;
  tipo: string;
  unidad: string;
  precio_usd: number | null;
}

export interface Deposito extends ConMarcas {
  nombre: string;
  establecimiento_id: string | null;
}

export interface OrdenTrabajo extends ConMarcas {
  numero: number;
  tipo: TipoLabor;
  fecha: string;
  campania_id: string | null;
  deposito_id: string | null;
  deposito: string | null;
  contratista: string | null;
  costo_usd_ha: number | null;
  instrucciones: string | null;
  anulada: boolean;
  estado: EstadoOrden;
  superficie_ha: number;
  avance_pct: number;
  lotes: { lote_id: string; lote: string; superficie_ha: number; realizada: boolean; fecha_realizada: string | null }[];
  insumos: { insumo_id: string; insumo: string; unidad: string; dosis_por_ha: number; total: number }[];
}

/** Labor tal como se guarda localmente (igual a lo que se sube). */
export type Labor = LaborInput & { actualizado_en?: string; eliminado_en?: string | null };
export type Lluvia = LluviaInput & { actualizado_en?: string; eliminado_en?: string | null };
export type Monitoreo = MonitoreoInput & { actualizado_en?: string; eliminado_en?: string | null; cantidad_fotos?: number };

/** Foto sacada en el campo, guardada en el teléfono hasta que se sube. */
export interface FotoPendiente {
  id: string;
  entidad: EntidadArchivo;
  entidad_id: string;
  uri: string;
  nombre: string;
  tipo_mime: string;
}

export interface DatosLocales {
  establecimientos: Establecimiento[];
  lotes: Lote[];
  campanias: Campania[];
  cultivos_lote: CultivoLote[];
  insumos: Insumo[];
  depositos: Deposito[];
  ordenes: OrdenTrabajo[];
  labores: Labor[];
  lluvias: Lluvia[];
  monitoreos: Monitoreo[];
  /** Foto del stock en la última sincronización. */
  stock: SaldoStock[];
}

export const DATOS_VACIOS: DatosLocales = {
  establecimientos: [],
  lotes: [],
  campanias: [],
  cultivos_lote: [],
  insumos: [],
  depositos: [],
  ordenes: [],
  labores: [],
  lluvias: [],
  monitoreos: [],
  stock: [],
};

/** Cambios hechos en el teléfono que todavía no llegaron al servidor. */
export interface Pendientes {
  labores: Record<string, Labor>;
  lluvias: Record<string, Lluvia>;
  monitoreos: Record<string, Monitoreo>;
  fotos: Record<string, FotoPendiente>;
}

export interface Rechazo {
  id: string;
  tipo: "labor" | "lluvia" | "monitoreo" | "foto";
  motivo: string;
}

/** Formas de los datos tal como los guarda la app en el teléfono. */
import type { LaborInput, LluviaInput, Rol } from "@campolisto/shared";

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

/** Labor tal como se guarda localmente (igual a lo que se sube). */
export type Labor = LaborInput & { actualizado_en?: string; eliminado_en?: string | null };
export type Lluvia = LluviaInput & { actualizado_en?: string; eliminado_en?: string | null };

export interface DatosLocales {
  establecimientos: Establecimiento[];
  lotes: Lote[];
  campanias: Campania[];
  cultivos_lote: CultivoLote[];
  insumos: Insumo[];
  labores: Labor[];
  lluvias: Lluvia[];
}

export const DATOS_VACIOS: DatosLocales = {
  establecimientos: [],
  lotes: [],
  campanias: [],
  cultivos_lote: [],
  insumos: [],
  labores: [],
  lluvias: [],
};

/** Cambios hechos en el teléfono que todavía no llegaron al servidor. */
export interface Pendientes {
  labores: Record<string, Labor>;
  lluvias: Record<string, Lluvia>;
}

export interface Rechazo {
  id: string;
  tipo: "labor" | "lluvia";
  motivo: string;
}

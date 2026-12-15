import type { EstadoOrden, TipoLabor } from "@campolisto/shared";

export const NOMBRES_TIPO: Record<TipoLabor, string> = {
  siembra: "Siembra",
  pulverizacion: "Pulverización",
  fertilizacion: "Fertilización",
  cosecha: "Cosecha",
  labranza: "Labranza",
  monitoreo: "Monitoreo",
  otra: "Otra",
};

export const NOMBRES_ESTADO: Record<EstadoOrden, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  completada: "Completada",
  anulada: "Anulada",
};

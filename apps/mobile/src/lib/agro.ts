import type { Intensidad, TipoHallazgo } from "@campolisto/shared";

/** Sugerencias para cargar rápido a campo (se puede escribir cualquier otra). */
export const SUGERENCIAS_HALLAZGO: Record<TipoHallazgo, string[]> = {
  maleza: ["Rama negra", "Yuyo colorado", "Sorgo de Alepo", "Capín", "Raigrás", "Gramón", "Pata de ganso"],
  plaga: ["Chinche", "Oruga bolillera", "Isoca medidora", "Cogollero", "Trips", "Arañuela", "Pulgón"],
  enfermedad: ["Mancha ojo de rana", "Roya", "Tizón", "Mancha amarilla", "Septoria", "Carbón"],
  otro: ["Granizo", "Anegamiento", "Falta de piso", "Fitotoxicidad"],
};

export const ESTADOS_FENOLOGICOS = ["VE", "V2", "V4", "V6", "V8", "VT", "R1", "R2", "R3", "R5", "R6", "Macollaje", "Encañazón", "Espigazón"];

export const NOMBRES_HALLAZGO: Record<TipoHallazgo, string> = { maleza: "Maleza", plaga: "Plaga", enfermedad: "Enfermedad", otro: "Otro" };
export const NOMBRES_INTENSIDAD: Record<Intensidad, string> = { baja: "Baja", media: "Media", alta: "Alta" };

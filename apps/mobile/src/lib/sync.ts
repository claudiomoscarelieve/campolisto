/**
 * Sincronización: primero sube lo pendiente y después baja los cambios del servidor.
 * Es seguro llamarla muchas veces (el servidor es idempotente).
 */
import { api } from "./api";
import { almacen } from "./almacen";
import type { DatosLocales, Pendientes, Rechazo } from "./tipos";

type ConId = { id: string; eliminado_en?: string | null };

/** Aplica cambios del servidor sobre la lista local: reemplaza por id y quita los borrados. */
export function fusionar<T extends ConId>(locales: T[], cambios: T[]): T[] {
  if (!cambios.length) return locales;
  const porId = new Map(locales.map((x) => [x.id, x]));
  for (const c of cambios) {
    if (c.eliminado_en) porId.delete(c.id);
    else porId.set(c.id, c);
  }
  return [...porId.values()];
}

export interface ResultadoSync {
  subidos: number;
  rechazados: Rechazo[];
  datos: DatosLocales;
  pendientes: Pendientes;
}

export async function sincronizar(token: string): Promise<ResultadoSync> {
  // 1) Subir. Se toma una foto de lo pendiente: lo que se cargue mientras tanto queda para la próxima.
  const pendientes = await almacen.leerPendientes();
  const labores = Object.values(pendientes.labores);
  const lluvias = Object.values(pendientes.lluvias);
  let rechazados: Rechazo[] = [];
  let subidos = 0;

  if (labores.length || lluvias.length) {
    const r = await api.subir(token, {
      labores: labores.map(({ actualizado_en, eliminado_en, ...l }) => l),
      lluvias: lluvias.map(({ actualizado_en, eliminado_en, ...l }) => l),
    });
    rechazados = r.rechazados;
    subidos = r.aceptados.labores.length + r.aceptados.lluvias.length;

    // Sacar de pendientes lo que el servidor ya resolvió, salvo que se haya editado de nuevo mientras tanto.
    const actuales = await almacen.leerPendientes();
    const resueltos = {
      labores: [...r.aceptados.labores, ...r.descartados.labores, ...r.rechazados.filter((x) => x.tipo === "labor").map((x) => x.id)],
      lluvias: [...r.aceptados.lluvias, ...r.descartados.lluvias, ...r.rechazados.filter((x) => x.tipo === "lluvia").map((x) => x.id)],
    };
    for (const id of resueltos.labores) {
      if (actuales.labores[id]?.modificado_en === pendientes.labores[id]?.modificado_en) delete actuales.labores[id];
    }
    for (const id of resueltos.lluvias) {
      if (actuales.lluvias[id]?.modificado_en === pendientes.lluvias[id]?.modificado_en) delete actuales.lluvias[id];
    }
    await almacen.guardarPendientes(actuales);
    if (rechazados.length) await almacen.guardarRechazos([...(await almacen.leerRechazos()), ...rechazados].slice(-50));
  }

  // 2) Bajar cambios
  const desde = await almacen.leerUltimaSync();
  const cambios = await api.bajar(token, desde);
  const locales = await almacen.leerDatos();
  const datos: DatosLocales = {
    establecimientos: fusionar(locales.establecimientos, cambios.establecimientos as DatosLocales["establecimientos"]),
    lotes: fusionar(locales.lotes, cambios.lotes as DatosLocales["lotes"]),
    campanias: fusionar(locales.campanias, cambios.campanias as DatosLocales["campanias"]),
    cultivos_lote: fusionar(locales.cultivos_lote, cambios.cultivos_lote as DatosLocales["cultivos_lote"]),
    insumos: fusionar(locales.insumos, cambios.insumos as DatosLocales["insumos"]),
    depositos: fusionar(locales.depositos, cambios.depositos as DatosLocales["depositos"]),
    ordenes: fusionar(locales.ordenes, cambios.ordenes as DatosLocales["ordenes"]),
    labores: fusionar(locales.labores, cambios.labores as DatosLocales["labores"]),
    lluvias: fusionar(locales.lluvias, cambios.lluvias as DatosLocales["lluvias"]),
    stock: cambios.stock ?? locales.stock,
  };
  await almacen.guardarDatos(datos);
  await almacen.guardarUltimaSync(cambios.servidor_ahora);

  return { subidos, rechazados, datos, pendientes: await almacen.leerPendientes() };
}

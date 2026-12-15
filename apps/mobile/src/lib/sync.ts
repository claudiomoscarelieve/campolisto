/**
 * Sincronización: primero sube lo pendiente y después baja los cambios del servidor.
 * Es seguro llamarla muchas veces (el servidor es idempotente).
 */
import { api } from "./api";
import { almacen } from "./almacen";
import { borrarFotoLocal, subirFoto } from "./fotos";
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
  const monitoreos = Object.values(pendientes.monitoreos);
  let rechazados: Rechazo[] = [];
  let subidos = 0;

  if (labores.length || lluvias.length || monitoreos.length) {
    const r = await api.subir(token, {
      labores: labores.map(({ actualizado_en, eliminado_en, ...l }) => l),
      lluvias: lluvias.map(({ actualizado_en, eliminado_en, ...l }) => l),
      monitoreos: monitoreos.map(({ actualizado_en, eliminado_en, cantidad_fotos, ...m }) => m),
    });
    rechazados = r.rechazados;
    subidos = r.aceptados.labores.length + r.aceptados.lluvias.length + r.aceptados.monitoreos.length;

    // Sacar de pendientes lo que el servidor ya resolvió, salvo que se haya editado de nuevo mientras tanto.
    const actuales = await almacen.leerPendientes();
    const resueltos = {
      labores: [...r.aceptados.labores, ...r.descartados.labores, ...r.rechazados.filter((x) => x.tipo === "labor").map((x) => x.id)],
      lluvias: [...r.aceptados.lluvias, ...r.descartados.lluvias, ...r.rechazados.filter((x) => x.tipo === "lluvia").map((x) => x.id)],
      monitoreos: [...r.aceptados.monitoreos, ...r.descartados.monitoreos, ...r.rechazados.filter((x) => x.tipo === "monitoreo").map((x) => x.id)],
    };
    for (const id of resueltos.labores) {
      if (actuales.labores[id]?.modificado_en === pendientes.labores[id]?.modificado_en) delete actuales.labores[id];
    }
    for (const id of resueltos.lluvias) {
      if (actuales.lluvias[id]?.modificado_en === pendientes.lluvias[id]?.modificado_en) delete actuales.lluvias[id];
    }
    for (const id of resueltos.monitoreos) {
      if (actuales.monitoreos[id]?.modificado_en === pendientes.monitoreos[id]?.modificado_en) delete actuales.monitoreos[id];
    }
    // Fotos de un monitoreo que el servidor rechazó: no van a poder subirse
    const monitoreosRechazados = new Set(r.rechazados.filter((x) => x.tipo === "monitoreo").map((x) => x.id));
    for (const f of Object.values(actuales.fotos)) if (monitoreosRechazados.has(f.entidad_id)) delete actuales.fotos[f.id];
    await almacen.guardarPendientes(actuales);
    if (rechazados.length) await almacen.guardarRechazos([...(await almacen.leerRechazos()), ...rechazados].slice(-50));
  }

  // 1b) Subir fotos, una por una, solo cuando su registro ya está en el servidor
  {
    const actuales = await almacen.leerPendientes();
    for (const foto of Object.values(actuales.fotos)) {
      const registroPendiente = actuales.monitoreos[foto.entidad_id] || actuales.labores[foto.entidad_id];
      if (registroPendiente) continue;
      const resultado = await subirFoto(token, foto);
      const ahora = await almacen.leerPendientes();
      delete ahora.fotos[foto.id];
      await almacen.guardarPendientes(ahora);
      if (resultado === "ok") subidos++;
      else rechazados.push({ id: foto.id, tipo: "foto", motivo: resultado.rechazada });
      await borrarFotoLocal(foto);
    }
    if (rechazados.some((x) => x.tipo === "foto")) {
      await almacen.guardarRechazos([...(await almacen.leerRechazos()), ...rechazados.filter((x) => x.tipo === "foto")].slice(-50));
    }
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
    monitoreos: fusionar(locales.monitoreos, (cambios.monitoreos ?? []) as DatosLocales["monitoreos"]),
    stock: cambios.stock ?? locales.stock,
  };
  await almacen.guardarDatos(datos);
  await almacen.guardarUltimaSync(cambios.servidor_ahora);

  return { subidos, rechazados, datos, pendientes: await almacen.leerPendientes() };
}

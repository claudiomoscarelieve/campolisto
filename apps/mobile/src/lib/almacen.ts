/**
 * Persistencia local en el teléfono (AsyncStorage). Todo lo que se carga en el campo
 * queda guardado acá hasta que se sincroniza.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DATOS_VACIOS, type DatosLocales, type Pendientes, type Rechazo, type Sesion } from "./tipos";

const CLAVES = {
  sesion: "campolisto:sesion",
  datos: "campolisto:datos",
  pendientes: "campolisto:pendientes",
  ultimaSync: "campolisto:ultima-sync",
  rechazos: "campolisto:rechazos",
} as const;

async function leer<T>(clave: string, porDefecto: T): Promise<T> {
  const crudo = await AsyncStorage.getItem(clave);
  if (!crudo) return porDefecto;
  try {
    return JSON.parse(crudo) as T;
  } catch {
    return porDefecto;
  }
}

async function escribir(clave: string, valor: unknown) {
  if (valor === null || valor === undefined) await AsyncStorage.removeItem(clave);
  else await AsyncStorage.setItem(clave, JSON.stringify(valor));
}

export const almacen = {
  leerSesion: () => leer<Sesion | null>(CLAVES.sesion, null),
  guardarSesion: (s: Sesion | null) => escribir(CLAVES.sesion, s),

  leerDatos: async () => ({ ...DATOS_VACIOS, ...(await leer<Partial<DatosLocales>>(CLAVES.datos, {})) }),
  guardarDatos: (d: DatosLocales) => escribir(CLAVES.datos, d),

  leerPendientes: async (): Promise<Pendientes> => ({
    labores: {},
    lluvias: {},
    monitoreos: {},
    fotos: {},
    ...(await leer<Partial<Pendientes>>(CLAVES.pendientes, {})),
  }),
  guardarPendientes: (p: Pendientes) => escribir(CLAVES.pendientes, p),

  leerUltimaSync: () => leer<string | null>(CLAVES.ultimaSync, null),
  guardarUltimaSync: (v: string | null) => escribir(CLAVES.ultimaSync, v),

  leerRechazos: () => leer<Rechazo[]>(CLAVES.rechazos, []),
  guardarRechazos: (r: Rechazo[]) => escribir(CLAVES.rechazos, r),

  /** Al cerrar sesión se borra todo (la pantalla avisa antes si hay cambios sin subir). */
  async limpiarAlSalir() {
    await AsyncStorage.multiRemove(Object.values(CLAVES));
  },
};

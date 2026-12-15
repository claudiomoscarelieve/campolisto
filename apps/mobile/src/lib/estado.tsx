/**
 * Estado global de la app: sesión, datos locales, pendientes y sincronización automática
 * cuando vuelve la conexión.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { api, ErrorApi } from "./api";
import { almacen } from "./almacen";
import { fusionar, sincronizar } from "./sync";
import { DATOS_VACIOS, type DatosLocales, type FotoPendiente, type Labor, type Lluvia, type Monitoreo, type Pendientes, type Rechazo, type Sesion } from "./tipos";

interface Estado {
  cargando: boolean;
  sesion: Sesion | null;
  /** Datos del servidor + cambios locales todavía no subidos. */
  datos: DatosLocales;
  cantidadPendientes: number;
  esPendiente: (id: string) => boolean;
  rechazos: Rechazo[];
  sincronizando: boolean;
  ultimoError: string | null;
  ultimaSync: string | null;
  ingresar: (email: string, password: string) => Promise<void>;
  salir: () => Promise<void>;
  guardarLabor: (l: Labor) => Promise<void>;
  guardarLluvia: (l: Lluvia) => Promise<void>;
  guardarMonitoreo: (m: Monitoreo, fotos: FotoPendiente[]) => Promise<void>;
  /** Fotos sacadas en este teléfono que todavía no se subieron. */
  fotosPendientes: FotoPendiente[];
  sincronizarAhora: () => Promise<void>;
}

const Contexto = createContext<Estado | null>(null);

export function useEstado() {
  const e = useContext(Contexto);
  if (!e) throw new Error("useEstado fuera de <ProveedorEstado>");
  return e;
}

export function ProveedorEstado({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [datosServidor, setDatosServidor] = useState<DatosLocales>(DATOS_VACIOS);
  const [pendientes, setPendientes] = useState<Pendientes>({ labores: {}, lluvias: {}, monitoreos: {}, fotos: {} });
  const [rechazos, setRechazos] = useState<Rechazo[]>([]);
  const [sincronizando, setSincronizando] = useState(false);
  const [ultimoError, setUltimoError] = useState<string | null>(null);
  const [ultimaSync, setUltimaSync] = useState<string | null>(null);
  const enCurso = useRef(false);

  // Cargar lo guardado en el teléfono
  useEffect(() => {
    (async () => {
      const [s, d, p, r, u] = await Promise.all([
        almacen.leerSesion(),
        almacen.leerDatos(),
        almacen.leerPendientes(),
        almacen.leerRechazos(),
        almacen.leerUltimaSync(),
      ]);
      setSesion(s);
      setDatosServidor(d);
      setPendientes(p);
      setRechazos(r);
      setUltimaSync(u);
      setCargando(false);
    })();
  }, []);

  const sincronizarAhora = useCallback(async () => {
    if (!sesion || enCurso.current) return;
    enCurso.current = true;
    setSincronizando(true);
    try {
      const r = await sincronizar(sesion.token);
      setDatosServidor(r.datos);
      setPendientes(r.pendientes);
      setRechazos(await almacen.leerRechazos());
      setUltimaSync(await almacen.leerUltimaSync());
      setUltimoError(null);
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 401) {
        setUltimoError("La sesión venció. Volvé a ingresar.");
      } else {
        setUltimoError((e as Error).message);
      }
    } finally {
      enCurso.current = false;
      setSincronizando(false);
    }
  }, [sesion]);

  // Sincronizar al abrir y cada vez que vuelve la conexión
  useEffect(() => {
    if (!sesion) return;
    sincronizarAhora();
    let estabaConectado = true;
    // Solo miramos si hay red: la prueba de "internet alcanzable" falla seguido con señal rural.
    const quitar = NetInfo.addEventListener((s) => {
      const conectado = !!s.isConnected;
      if (conectado && !estabaConectado) sincronizarAhora();
      estabaConectado = conectado;
    });
    // Al volver a abrir la app también se sincroniza.
    const subAppState = AppState.addEventListener("change", (estado) => {
      if (estado === "active") sincronizarAhora();
    });
    // En la web, NetInfo no siempre avisa cuando vuelve la red: escuchar también el evento del navegador.
    const alVolverRed = () => sincronizarAhora();
    if (Platform.OS === "web") globalThis.addEventListener?.("online", alVolverRed);
    return () => {
      quitar();
      subAppState.remove();
      if (Platform.OS === "web") globalThis.removeEventListener?.("online", alVolverRed);
    };
  }, [sesion, sincronizarAhora]);

  // Si quedó algo sin subir, reintentar cada minuto (por si la red volvió sin avisar).
  const totalPendientes =
    Object.keys(pendientes.labores).length +
    Object.keys(pendientes.lluvias).length +
    Object.keys(pendientes.monitoreos).length +
    Object.keys(pendientes.fotos).length;
  const hayPendientes = totalPendientes > 0;
  useEffect(() => {
    if (!sesion || !hayPendientes) return;
    const t = setInterval(sincronizarAhora, 60_000);
    return () => clearInterval(t);
  }, [sesion, hayPendientes, sincronizarAhora]);

  const ingresar = useCallback(async (email: string, password: string) => {
    const s = await api.login(email.trim(), password);
    await almacen.guardarSesion(s);
    setSesion(s);
  }, []);

  const salir = useCallback(async () => {
    await almacen.limpiarAlSalir();
    setSesion(null);
    setDatosServidor(DATOS_VACIOS);
    setPendientes({ labores: {}, lluvias: {}, monitoreos: {}, fotos: {} });
    setRechazos([]);
    setUltimaSync(null);
  }, []);

  const guardarPendiente = useCallback(
    async (tipo: "labores" | "lluvias" | "monitoreos", registro: Labor | Lluvia | Monitoreo, fotos: FotoPendiente[] = []) => {
      const actuales = await almacen.leerPendientes();
      (actuales[tipo] as Record<string, Labor | Lluvia | Monitoreo>)[registro.id] = registro;
      for (const f of fotos) actuales.fotos[f.id] = f;
      await almacen.guardarPendientes(actuales);
      setPendientes(actuales);
      // Intentar subir enseguida; si no hay señal queda guardado.
      sincronizarAhora();
    },
    [sincronizarAhora],
  );

  const guardarLabor = useCallback((l: Labor) => guardarPendiente("labores", l), [guardarPendiente]);
  const guardarLluvia = useCallback((l: Lluvia) => guardarPendiente("lluvias", l), [guardarPendiente]);
  const guardarMonitoreo = useCallback((m: Monitoreo, fotos: FotoPendiente[]) => guardarPendiente("monitoreos", m, fotos), [guardarPendiente]);

  const datos = useMemo<DatosLocales>(() => {
    const comoLocal = <T extends { eliminado?: boolean }>(x: T) => ({ ...x, eliminado_en: x.eliminado ? "local" : null });
    return {
      ...datosServidor,
      labores: fusionar(datosServidor.labores, Object.values(pendientes.labores).map(comoLocal)),
      lluvias: fusionar(datosServidor.lluvias, Object.values(pendientes.lluvias).map(comoLocal)),
      monitoreos: fusionar(datosServidor.monitoreos, Object.values(pendientes.monitoreos).map(comoLocal)),
    };
  }, [datosServidor, pendientes]);

  const valor: Estado = {
    cargando,
    sesion,
    datos,
    cantidadPendientes: totalPendientes,
    esPendiente: (id) => id in pendientes.labores || id in pendientes.lluvias || id in pendientes.monitoreos,
    fotosPendientes: Object.values(pendientes.fotos),
    rechazos,
    sincronizando,
    ultimoError,
    ultimaSync,
    ingresar,
    salir,
    guardarLabor,
    guardarLluvia,
    guardarMonitoreo,
    sincronizarAhora,
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

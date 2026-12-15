import type { ArchivoInfo, EntidadArchivo, SyncPull, SyncPush, SyncPushResult } from "@campolisto/shared";
import type { Sesion } from "./tipos";

/**
 * URL de la API. Se configura con EXPO_PUBLIC_API_URL (ver apps/mobile/.env.example).
 * Ojo: en un teléfono físico "localhost" es el propio teléfono; usar la IP de la compu.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

export class ErrorApi extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function pedir<T>(ruta: string, opciones: { metodo?: string; token?: string; cuerpo?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${API_URL}${ruta}`, {
      method: opciones.metodo ?? "GET",
      headers: {
        ...(opciones.cuerpo !== undefined ? { "content-type": "application/json" } : {}),
        ...(opciones.token ? { authorization: `Bearer ${opciones.token}` } : {}),
      },
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi(0, "Sin conexión con el servidor");
  }
  const texto = await r.text();
  const datos = texto ? JSON.parse(texto) : undefined;
  if (!r.ok) throw new ErrorApi(r.status, (datos as { error?: string })?.error ?? `Error ${r.status}`);
  return datos as T;
}

export const api = {
  login: (email: string, password: string) =>
    pedir<Sesion>("/auth/login", { metodo: "POST", cuerpo: { email, password } }),

  subir: (token: string, cambios: SyncPush) =>
    pedir<SyncPushResult>("/sync", { metodo: "POST", token, cuerpo: cambios }),

  archivos: (token: string, entidad: EntidadArchivo, entidadId: string) =>
    pedir<ArchivoInfo[]>(`/archivos?entidad=${entidad}&entidad_id=${entidadId}`, { token }),

  bajar: (token: string, desde: string | null) =>
    pedir<SyncPull>(`/sync${desde ? `?desde=${encodeURIComponent(desde)}` : ""}`, { token }),
};

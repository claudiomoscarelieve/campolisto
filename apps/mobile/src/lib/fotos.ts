/**
 * Fotos del campo: se sacan con la cámara (o se eligen de la galería), se achican para
 * que suban rápido con poca señal, y quedan guardadas en el teléfono hasta subirlas.
 */
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Crypto from "expo-crypto";
import { API_URL, ErrorApi } from "./api";
import type { FotoPendiente } from "./tipos";

const LADO_MAXIMO = 1600; // px: suficiente para ver una plaga, ~200-400 KB en JPEG

async function guardarEnTelefono(uriTemporal: string, id: string): Promise<string> {
  if (Platform.OS === "web") return uriTemporal; // en la web ya es un data: URI
  // Carga diferida: el módulo nativo de archivos no existe en la web
  const { Directory, File, Paths } = await import("expo-file-system");
  const carpeta = new Directory(Paths.document, "fotos");
  if (!carpeta.exists) carpeta.create({ intermediates: true, idempotent: true });
  const destino = new File(carpeta, `${id}.jpg`);
  await new File(uriTemporal).copy(destino);
  return destino.uri;
}

/** Abre la cámara o la galería. Devuelve null si el usuario cancela. */
export async function tomarFoto(origen: "camara" | "galeria"): Promise<{ id: string; uri: string } | null> {
  const permiso = origen === "camara" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permiso.granted) throw new Error(origen === "camara" ? "Sin permiso para usar la cámara." : "Sin permiso para ver la galería.");
  const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };
  const r = origen === "camara" ? await ImagePicker.launchCameraAsync(opciones) : await ImagePicker.launchImageLibraryAsync(opciones);
  if (r.canceled || !r.assets?.[0]) return null;
  const original = r.assets[0];

  const contexto = ImageManipulator.manipulate(original.uri);
  if (Math.max(original.width, original.height) > LADO_MAXIMO) {
    contexto.resize(original.width >= original.height ? { width: LADO_MAXIMO } : { height: LADO_MAXIMO });
  }
  const imagen = await contexto.renderAsync();
  const web = Platform.OS === "web";
  const guardada = await imagen.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: web });
  const id = Crypto.randomUUID();
  const uri = web && guardada.base64 ? `data:image/jpeg;base64,${guardada.base64}` : await guardarEnTelefono(guardada.uri, id);
  return { id, uri };
}

/** Sube una foto pendiente. Devuelve "ok", "rechazada" (no tiene sentido reintentar) o lanza si no hay conexión. */
export async function subirFoto(token: string, foto: FotoPendiente): Promise<"ok" | { rechazada: string }> {
  const datos = await (await fetch(foto.uri)).blob();
  const q = new URLSearchParams({ entidad: foto.entidad, entidad_id: foto.entidad_id, nombre: foto.nombre });
  let r: Response;
  try {
    r = await fetch(`${API_URL}/archivos/${foto.id}?${q}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, "content-type": foto.tipo_mime },
      body: datos,
    });
  } catch {
    throw new ErrorApi(0, "Sin conexión con el servidor");
  }
  if (r.ok) return "ok";
  const error = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${r.status}`;
  if ([413, 415, 422].includes(r.status)) return { rechazada: error };
  throw new ErrorApi(r.status, error);
}

/** Borra la copia local una vez subida. */
export async function borrarFotoLocal(foto: FotoPendiente) {
  if (Platform.OS === "web" || !foto.uri.startsWith("file:")) return;
  try {
    const { File } = await import("expo-file-system");
    const f = new File(foto.uri);
    if (f.exists) f.delete();
  } catch {
    /* si no se puede borrar, no es grave */
  }
}

import { useEffect, useState } from "react";
import { MAX_ARCHIVO_BYTES, TIPOS_ARCHIVO, type ArchivoInfo, type EntidadArchivo } from "@campolisto/shared";
import { api } from "../api";

/** Miniatura que carga la imagen con la sesión (las imágenes no son públicas). */
export function Miniatura({ archivo, tamano = 96 }: { archivo: ArchivoInfo; tamano?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    if (archivo.tipo_mime.startsWith("image/")) {
      api.urlArchivo(archivo.id).then((x) => {
        u = x;
        setUrl(x);
      }).catch(() => {});
    }
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [archivo.id, archivo.tipo_mime]);

  const abrir = async () => window.open(url ?? (await api.urlArchivo(archivo.id)), "_blank");
  return (
    <button type="button" className="miniatura" style={{ width: tamano, height: tamano }} onClick={abrir} title={archivo.nombre}>
      {archivo.tipo_mime.startsWith("image/") ? (url ? <img src={url} alt={archivo.nombre} /> : "…") : <span>PDF<br />{archivo.nombre.slice(0, 14)}</span>}
    </button>
  );
}

/** Lista y carga de adjuntos (fotos y PDF) de un monitoreo, labor u orden. */
export function Adjuntos({ entidad, entidadId, puedeSubir, titulo = "Adjuntos" }: { entidad: EntidadArchivo; entidadId: string; puedeSubir: boolean; titulo?: string }) {
  const [archivos, setArchivos] = useState<ArchivoInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const cargar = () => api.archivos(entidad, entidadId).then(setArchivos).catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entidad, entidadId]);

  async function subir(lista: FileList | null) {
    if (!lista?.length) return;
    setError(null);
    setSubiendo(true);
    try {
      for (const f of Array.from(lista)) {
        if (!(TIPOS_ARCHIVO as readonly string[]).includes(f.type)) throw new Error(`${f.name}: solo fotos (JPG, PNG, WebP) o PDF.`);
        if (f.size > MAX_ARCHIVO_BYTES) throw new Error(`${f.name}: supera los ${MAX_ARCHIVO_BYTES / 1024 / 1024} MB.`);
        await api.subirArchivo(entidad, entidadId, f);
      }
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="columna">
      <h3>{titulo}</h3>
      {archivos.length === 0 && <p className="tenue">Sin adjuntos.</p>}
      <div className="galeria">
        {archivos.map((a) => (
          <div key={a.id} className="adjunto">
            <Miniatura archivo={a} />
            {puedeSubir && (
              <button
                type="button"
                className="enlace peligro no-imprimir"
                onClick={async () => {
                  if (!window.confirm(`¿Borrar ${a.nombre}?`)) return;
                  await api.borrarArchivo(a.id).catch((e) => setError(e.message));
                  cargar();
                }}
              >
                Borrar
              </button>
            )}
          </div>
        ))}
      </div>
      {puedeSubir && (
        <label className="no-imprimir">
          {subiendo ? "Subiendo…" : "Agregar foto o PDF (receta, remito)"}
          <input type="file" accept={TIPOS_ARCHIVO.join(",")} multiple onChange={(e) => subir(e.target.files)} disabled={subiendo} aria-label="Agregar adjunto" />
        </label>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

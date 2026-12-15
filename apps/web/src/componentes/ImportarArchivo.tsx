import { useState } from "react";
import { leerArchivoLotes, formatoHa, type LoteImportado } from "../geo";

export interface FilaImportacion extends LoteImportado {
  incluir: boolean;
}

interface Props {
  filas: FilaImportacion[];
  onFilas: (f: FilaImportacion[]) => void;
  onImportar: () => Promise<void>;
  onCancelar: () => void;
  nombreCampo: string;
}

/** Elegir un KML/KMZ/GeoJSON, revisar los lotes que trae y confirmar la importación. */
export function ImportarArchivo({ filas, onFilas, onImportar, onCancelar, nombreCampo }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [importando, setImportando] = useState(false);

  async function elegir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    try {
      const lotes = await leerArchivoLotes(archivo);
      onFilas(lotes.map((l) => ({ ...l, incluir: true })));
    } catch (e) {
      onFilas([]);
      setError((e as Error).message);
    }
  }

  const elegidas = filas.filter((f) => f.incluir);
  const total = elegidas.reduce((a, f) => a + f.hectareas, 0);

  return (
    <div className="panel-seccion">
      <h3>Importar lotes</h3>
      <p className="tenue">
        Archivo KML o KMZ (Google Earth, monitores de siembra, mensuras) o GeoJSON. Se agregan al campo <b>{nombreCampo}</b>.
      </p>
      <input type="file" accept=".kml,.kmz,.geojson,.json" onChange={(e) => elegir(e.target.files?.[0])} aria-label="Archivo de lotes" />
      {error && <p className="error">{error}</p>}

      {filas.length > 0 && (
        <>
          <table className="tabla">
            <thead>
              <tr>
                <th />
                <th>Nombre</th>
                <th className="num">Sup.</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i}>
                  <td>
                    <input
                      type="checkbox"
                      checked={f.incluir}
                      aria-label={`Incluir ${f.nombre}`}
                      onChange={(e) => onFilas(filas.map((x, j) => (j === i ? { ...x, incluir: e.target.checked } : x)))}
                    />
                  </td>
                  <td>
                    <input
                      className="compacto"
                      value={f.nombre}
                      onChange={(e) => onFilas(filas.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))}
                    />
                  </td>
                  <td className="num">{formatoHa(f.hectareas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tenue">
            {elegidas.length} lote(s) · {formatoHa(total)} aprox. La superficie final la calcula el servidor.
          </p>
        </>
      )}

      <div className="acciones">
        <button
          className="primario"
          disabled={!elegidas.length || importando || elegidas.some((f) => !f.nombre.trim())}
          onClick={async () => {
            setImportando(true);
            setError(null);
            try {
              await onImportar();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setImportando(false);
            }
          }}
        >
          {importando ? "Importando…" : `Importar ${elegidas.length || ""} lote(s)`}
        </button>
        <button onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

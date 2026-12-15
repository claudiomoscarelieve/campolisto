-- Monitoreo de cultivos (recorridas) y archivos adjuntos (fotos, recetas, remitos)

CREATE TABLE monitoreos (
  id                uuid PRIMARY KEY,                -- generado en el teléfono
  empresa_id        uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  lote_id           uuid NOT NULL REFERENCES lotes(id),
  campania_id       uuid REFERENCES campanias(id),
  fecha             date NOT NULL,
  estado_fenologico text,                            -- ej: V6, R3, macollaje
  -- [{tipo: maleza|plaga|enfermedad|otro, nombre, intensidad: baja|media|alta, notas}]
  hallazgos         jsonb NOT NULL DEFAULT '[]'::jsonb,
  observaciones     text,
  ubicacion         geometry(Point, 4326),
  creado_por        uuid REFERENCES usuarios(id),
  modificado_en     timestamptz NOT NULL,
  actualizado_en    timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en      timestamptz
);
CREATE INDEX monitoreos_lote_idx ON monitoreos (lote_id, fecha);
CREATE INDEX monitoreos_sync_idx ON monitoreos (empresa_id, actualizado_en);
CREATE TRIGGER monitoreos_actualizado_en BEFORE UPDATE ON monitoreos FOR EACH ROW EXECUTE FUNCTION set_actualizado_en();

-- Archivos guardados en la base (fotos ya comprimidas en el teléfono, PDF chicos).
-- Si el volumen crece, se pasa el contenido a un almacenamiento de objetos sin cambiar la API.
CREATE TABLE archivos (
  id              uuid PRIMARY KEY,                  -- generado por quien sube, para reintentar sin duplicar
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  entidad         text NOT NULL CHECK (entidad IN ('monitoreo','labor','orden')),
  entidad_id      uuid NOT NULL,
  nombre          text NOT NULL,
  tipo_mime       text NOT NULL,
  tamano          integer NOT NULL,
  contenido       bytea NOT NULL,
  creado_por      uuid REFERENCES usuarios(id),
  creado_en       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX archivos_entidad_idx ON archivos (empresa_id, entidad, entidad_id);

-- CampoListo: esquema inicial del MVP agrícola
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Marca la fecha de actualización en el servidor (la usa la sincronización).
CREATE OR REPLACE FUNCTION set_actualizado_en() RETURNS trigger AS $$
BEGIN
  NEW.actualizado_en := clock_timestamp();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE empresas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre          text NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuarios (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  email           text NOT NULL,
  nombre          text NOT NULL,
  password_hash   text NOT NULL,
  rol             text NOT NULL CHECK (rol IN ('dueno','encargado','operario','asesor')),
  creado_en       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX usuarios_email_uq ON usuarios (lower(email));

CREATE TABLE establecimientos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  localidad       text,
  provincia       text,
  actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en    timestamptz
);

CREATE TABLE lotes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id           uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  establecimiento_id   uuid NOT NULL REFERENCES establecimientos(id),
  nombre               text NOT NULL,
  geometria            geometry(MultiPolygon, 4326),
  superficie_manual_ha numeric(12,2),
  -- Superficie calculada del contorno (geodésica, en hectáreas)
  superficie_calc_ha   numeric(12,2) GENERATED ALWAYS AS
                         (round((ST_Area(geometria::geography) / 10000)::numeric, 2)) STORED,
  actualizado_en       timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en         timestamptz
);
CREATE INDEX lotes_geometria_idx ON lotes USING gist (geometria);
CREATE INDEX lotes_establecimiento_idx ON lotes (establecimiento_id);

CREATE TABLE campanias (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  fecha_inicio    date NOT NULL,
  fecha_fin       date NOT NULL CHECK (fecha_fin >= fecha_inicio),
  actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en    timestamptz
);

CREATE TABLE cultivos_lote (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id                 uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  campania_id                uuid NOT NULL REFERENCES campanias(id),
  lote_id                    uuid NOT NULL REFERENCES lotes(id),
  cultivo                    text NOT NULL,
  variedad                   text,
  fecha_siembra              date,
  superficie_ha              numeric(12,2),
  rendimiento_estimado_t_ha  numeric(8,2),
  rendimiento_real_t_ha      numeric(8,2),
  precio_esperado_usd_t      numeric(10,2),
  actualizado_en             timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en               timestamptz
);
CREATE INDEX cultivos_lote_campania_idx ON cultivos_lote (campania_id, lote_id);

CREATE TABLE insumos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  tipo            text NOT NULL CHECK (tipo IN ('semilla','fertilizante','fitosanitario','combustible','otro')),
  unidad          text NOT NULL CHECK (unidad IN ('kg','l','bolsa','unidad','t')),
  precio_usd      numeric(12,2),
  actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en    timestamptz
);

-- Labores: se crean en el dispositivo (id UUID del cliente) y se sincronizan.
CREATE TABLE labores (
  id              uuid PRIMARY KEY,
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  lote_id         uuid NOT NULL REFERENCES lotes(id),
  campania_id     uuid REFERENCES campanias(id),
  tipo            text NOT NULL CHECK (tipo IN ('siembra','pulverizacion','fertilizacion','cosecha','labranza','monitoreo','otra')),
  fecha           date NOT NULL,
  superficie_ha   numeric(12,2),
  contratista     text,
  costo_usd_ha    numeric(10,2),
  observaciones   text,
  ubicacion       geometry(Point, 4326),
  creado_por      uuid REFERENCES usuarios(id),
  modificado_en   timestamptz NOT NULL,          -- reloj del dispositivo, para resolver conflictos
  actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en    timestamptz
);
CREATE INDEX labores_lote_idx ON labores (lote_id, fecha);

CREATE TABLE labor_insumos (
  labor_id        uuid NOT NULL REFERENCES labores(id) ON DELETE CASCADE,
  insumo_id       uuid NOT NULL REFERENCES insumos(id),
  dosis_por_ha    numeric(12,3) NOT NULL,
  PRIMARY KEY (labor_id, insumo_id)
);

CREATE TABLE lluvias (
  id                  uuid PRIMARY KEY,
  empresa_id          uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  establecimiento_id  uuid NOT NULL REFERENCES establecimientos(id),
  fecha               date NOT NULL,
  mm                  numeric(6,1) NOT NULL CHECK (mm >= 0),
  observaciones       text,
  creado_por          uuid REFERENCES usuarios(id),
  modificado_en       timestamptz NOT NULL,
  actualizado_en      timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en        timestamptz
);
CREATE INDEX lluvias_establecimiento_idx ON lluvias (establecimiento_id, fecha);

-- Índices para la sincronización incremental y triggers de actualizado_en
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['establecimientos','lotes','campanias','cultivos_lote','insumos','labores','lluvias'] LOOP
    EXECUTE format('CREATE INDEX %I ON %I (empresa_id, actualizado_en)', t || '_sync_idx', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_actualizado_en()', t || '_actualizado_en', t);
  END LOOP;
END $$;

-- Tenencia del lote, tipo de siembra, stock de insumos y órdenes de trabajo

-- A1: tenencia del lote y cultivo de 1ra / 2da / tardío
ALTER TABLE lotes
  ADD COLUMN propietario text,
  ADD COLUMN condicion text NOT NULL DEFAULT 'propio'
    CHECK (condicion IN ('propio','arrendado','aparceria','otro'));

ALTER TABLE cultivos_lote
  ADD COLUMN siembra text NOT NULL DEFAULT 'primera'
    CHECK (siembra IN ('primera','segunda','tardio'));

-- A2: depósitos y movimientos de stock
CREATE TABLE depositos (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id          uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  establecimiento_id  uuid REFERENCES establecimientos(id),
  nombre              text NOT NULL,
  actualizado_en      timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en        timestamptz
);
CREATE INDEX depositos_sync_idx ON depositos (empresa_id, actualizado_en);
CREATE TRIGGER depositos_actualizado_en BEFORE UPDATE ON depositos FOR EACH ROW EXECUTE FUNCTION set_actualizado_en();

-- Costo promedio ponderado de compras (se recalcula con cada ingreso)
ALTER TABLE insumos ADD COLUMN costo_promedio_usd numeric(12,4);

-- Cada fila afecta a un depósito: cantidad positiva entra, negativa sale.
-- Un remito o una transferencia agrupa varias filas con el mismo grupo_id.
CREATE TABLE movimientos_stock (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  grupo_id        uuid NOT NULL,
  tipo            text NOT NULL CHECK (tipo IN ('ingreso','consumo','transferencia','ajuste')),
  fecha           date NOT NULL,
  deposito_id     uuid NOT NULL REFERENCES depositos(id),
  insumo_id       uuid NOT NULL REFERENCES insumos(id),
  cantidad        numeric(14,3) NOT NULL CHECK (cantidad <> 0),
  precio_usd      numeric(12,4),              -- solo ingresos
  proveedor       text,
  comprobante     text,                       -- nro. de remito o factura
  observaciones   text,
  labor_id        uuid REFERENCES labores(id) ON DELETE CASCADE,  -- consumos generados por una labor
  creado_por      uuid REFERENCES usuarios(id),
  creado_en       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX movimientos_stock_saldo_idx ON movimientos_stock (empresa_id, insumo_id, deposito_id);
CREATE INDEX movimientos_stock_grupo_idx ON movimientos_stock (grupo_id);
CREATE INDEX movimientos_stock_labor_idx ON movimientos_stock (labor_id);

-- La labor indica de qué depósito salieron los insumos
ALTER TABLE labores ADD COLUMN deposito_id uuid REFERENCES depositos(id);

-- A3: órdenes de trabajo
CREATE TABLE ordenes_trabajo (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  numero          integer NOT NULL,
  tipo            text NOT NULL CHECK (tipo IN ('siembra','pulverizacion','fertilizacion','cosecha','labranza','monitoreo','otra')),
  fecha           date NOT NULL,                 -- fecha programada
  campania_id     uuid REFERENCES campanias(id),
  deposito_id     uuid REFERENCES depositos(id),
  contratista     text,
  costo_usd_ha    numeric(10,2),
  instrucciones   text,
  anulada         boolean NOT NULL DEFAULT false,
  creado_por      uuid REFERENCES usuarios(id),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  eliminado_en    timestamptz,
  UNIQUE (empresa_id, numero)
);
CREATE INDEX ordenes_trabajo_sync_idx ON ordenes_trabajo (empresa_id, actualizado_en);
CREATE TRIGGER ordenes_trabajo_actualizado_en BEFORE UPDATE ON ordenes_trabajo FOR EACH ROW EXECUTE FUNCTION set_actualizado_en();

CREATE TABLE ot_lotes (
  orden_id        uuid NOT NULL REFERENCES ordenes_trabajo(id) ON DELETE CASCADE,
  lote_id         uuid NOT NULL REFERENCES lotes(id),
  superficie_ha   numeric(12,2) NOT NULL CHECK (superficie_ha > 0),
  PRIMARY KEY (orden_id, lote_id)
);

CREATE TABLE ot_insumos (
  orden_id        uuid NOT NULL REFERENCES ordenes_trabajo(id) ON DELETE CASCADE,
  insumo_id       uuid NOT NULL REFERENCES insumos(id),
  dosis_por_ha    numeric(12,3) NOT NULL CHECK (dosis_por_ha >= 0),
  PRIMARY KEY (orden_id, insumo_id)
);

-- La labor realizada puede venir de una orden
ALTER TABLE labores ADD COLUMN orden_id uuid REFERENCES ordenes_trabajo(id);
CREATE INDEX labores_orden_idx ON labores (orden_id) WHERE orden_id IS NOT NULL;

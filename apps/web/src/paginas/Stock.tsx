import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { SaldoStock } from "@campolisto/shared";
import { api, type Deposito, type Establecimiento, type Insumo, type MovimientoStock } from "../api";

type Formulario = "ingreso" | "transferencia" | "ajuste" | "depositos" | null;

const hoy = () => new Date().toISOString().slice(0, 10);
const num = (s: string) => {
  const n = Number(s.replace(",", "."));
  return s.trim() && Number.isFinite(n) ? n : null;
};
const fmt = (n: number | null | undefined, dec = 2) => (n == null ? "—" : n.toLocaleString("es-AR", { maximumFractionDigits: dec }));
const usd = (n: number | null | undefined) => (n == null ? "—" : `US$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const NOMBRE_TIPO: Record<MovimientoStock["tipo"], string> = {
  ingreso: "Ingreso",
  consumo: "Consumo en labor",
  transferencia: "Transferencia",
  ajuste: "Ajuste",
};

export function Stock({ puedeEditar }: { puedeEditar: boolean }) {
  const [saldos, setSaldos] = useState<SaldoStock[]>([]);
  const [movs, setMovs] = useState<MovimientoStock[]>([]);
  const [depositos, setDepositos] = useState<Deposito[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [campos, setCampos] = useState<Establecimiento[]>([]);
  const [filtroDep, setFiltroDep] = useState("");
  const [vista, setVista] = useState<"saldos" | "movimientos">("saldos");
  const [form, setForm] = useState<Formulario>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = async () => {
    try {
      const [s, m, d, i, c] = await Promise.all([api.stock(), api.movimientos(), api.depositos(), api.insumos(), api.establecimientos()]);
      setSaldos(s);
      setMovs(m);
      setDepositos(d);
      setInsumos(i);
      setCampos(c);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    cargar();
  }, []);

  const visibles = useMemo(() => saldos.filter((s) => !filtroDep || s.deposito_id === filtroDep), [saldos, filtroDep]);
  const valorTotal = visibles.reduce((a, s) => a + (s.valor_usd ?? 0), 0);

  async function ejecutar(fn: () => Promise<unknown>, mensaje: string) {
    setError(null);
    setAviso(null);
    try {
      await fn();
      setForm(null);
      setAviso(mensaje);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const sinDepositos = depositos.length === 0;

  return (
    <div className="pagina">
      <div className="fila-titulo">
        <h2>Stock de insumos</h2>
        {puedeEditar && (
          <div className="acciones">
            <button className="primario" disabled={sinDepositos || !insumos.length} onClick={() => setForm("ingreso")}>
              Ingreso (remito)
            </button>
            <button disabled={depositos.length < 2} onClick={() => setForm("transferencia")}>
              Transferencia
            </button>
            <button disabled={sinDepositos} onClick={() => setForm("ajuste")}>
              Ajuste
            </button>
            <button onClick={() => setForm("depositos")}>Depósitos</button>
          </div>
        )}
      </div>
      {sinDepositos && (
        <p className="aviso">
          Primero creá al menos un depósito (galpón, tanque, silo) con el botón <b>Depósitos</b>.
        </p>
      )}
      {!insumos.length && <p className="aviso">Cargá los insumos en la pestaña Insumos para poder registrar movimientos.</p>}
      {error && <p className="error">{error}</p>}
      {aviso && <p className="aviso">{aviso}</p>}

      {form === "ingreso" && (
        <FormIngreso depositos={depositos} insumos={insumos} onCancelar={() => setForm(null)} onGuardar={(d) => ejecutar(() => api.ingresoStock(d), "Ingreso registrado.")} />
      )}
      {form === "transferencia" && (
        <FormTransferencia depositos={depositos} insumos={insumos} onCancelar={() => setForm(null)} onGuardar={(d) => ejecutar(() => api.transferenciaStock(d), "Transferencia registrada.")} />
      )}
      {form === "ajuste" && (
        <FormAjuste depositos={depositos} insumos={insumos} onCancelar={() => setForm(null)} onGuardar={(d) => ejecutar(() => api.ajusteStock(d), "Ajuste registrado.")} />
      )}
      {form === "depositos" && (
        <Depositos
          depositos={depositos}
          campos={campos}
          onCerrar={() => setForm(null)}
          onCrear={(d) => ejecutar(() => api.crearDeposito(d), "Depósito creado.")}
          onBorrar={(id) => ejecutar(() => api.borrarDeposito(id), "Depósito eliminado.")}
        />
      )}

      <div className="fila-titulo">
        <div className="acciones">
          <button className={vista === "saldos" ? "primario" : ""} onClick={() => setVista("saldos")}>
            Existencias
          </button>
          <button className={vista === "movimientos" ? "primario" : ""} onClick={() => setVista("movimientos")}>
            Movimientos
          </button>
        </div>
        {vista === "saldos" && (
          <select value={filtroDep} onChange={(e) => setFiltroDep(e.target.value)} aria-label="Filtrar por depósito">
            <option value="">Todos los depósitos</option>
            {depositos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        )}
      </div>

      {vista === "saldos" ? (
        <table className="tabla" data-testid="tabla-stock">
          <thead>
            <tr>
              <th>Insumo</th>
              <th>Depósito</th>
              <th className="num">Cantidad</th>
              <th className="num">Costo unit.</th>
              <th className="num">Valor</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((s) => (
              <tr key={s.insumo_id + s.deposito_id} className={s.cantidad < 0 ? "negativo" : ""}>
                <td>{s.insumo}</td>
                <td>{s.deposito}</td>
                <td className="num">
                  {fmt(s.cantidad, 3)} {s.unidad}
                </td>
                <td className="num">{usd(s.costo_unitario_usd)}</td>
                <td className="num">{usd(s.valor_usd)}</td>
              </tr>
            ))}
            {visibles.length === 0 && (
              <tr>
                <td colSpan={5} className="tenue">
                  Sin existencias.
                </td>
              </tr>
            )}
          </tbody>
          {visibles.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4}>
                  <b>Valor total</b> <span className="tenue">(costo promedio ponderado de compras)</span>
                </td>
                <td className="num">
                  <b>{usd(valorTotal)}</b>
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      ) : (
        <table className="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Tipo</th>
              <th>Insumo</th>
              <th>Depósito</th>
              <th className="num">Cantidad</th>
              <th>Detalle</th>
              {puedeEditar && <th />}
            </tr>
          </thead>
          <tbody>
            {movs.map((m, i) => {
              const primeroDelGrupo = movs.findIndex((x) => x.grupo_id === m.grupo_id) === i;
              return (
                <tr key={m.id}>
                  <td>{m.fecha}</td>
                  <td>{NOMBRE_TIPO[m.tipo]}</td>
                  <td>{m.insumo}</td>
                  <td>{m.deposito}</td>
                  <td className={"num" + (m.cantidad < 0 ? " negativo" : "")}>
                    {m.cantidad > 0 ? "+" : ""}
                    {fmt(m.cantidad, 3)} {m.unidad}
                  </td>
                  <td className="tenue">{[m.proveedor, m.comprobante, m.observaciones].filter(Boolean).join(" · ")}</td>
                  {puedeEditar && (
                    <td className="num">
                      {primeroDelGrupo && m.tipo !== "consumo" && (
                        <button
                          className="enlace peligro"
                          onClick={() => {
                            if (window.confirm("¿Anular este movimiento completo (todas sus líneas)?")) ejecutar(() => api.anularMovimiento(m.grupo_id), "Movimiento anulado.");
                          }}
                        >
                          Anular
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {movs.length === 0 && (
              <tr>
                <td colSpan={7} className="tenue">
                  Sin movimientos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      <p className="tenue">Los consumos se generan solos al cargar una labor con depósito e insumos (desde la app o una orden de trabajo).</p>
    </div>
  );
}

interface FilaItem {
  insumo_id: string;
  cantidad: string;
  precio: string;
}

function ItemsInsumos({ items, onItems, insumos, conPrecio }: { items: FilaItem[]; onItems: (i: FilaItem[]) => void; insumos: Insumo[]; conPrecio: boolean }) {
  const cambiar = (i: number, cambio: Partial<FilaItem>) => onItems(items.map((x, j) => (j === i ? { ...x, ...cambio } : x)));
  return (
    <table className="tabla">
      <thead>
        <tr>
          <th>Insumo</th>
          <th className="num">Cantidad</th>
          {conPrecio && <th className="num">Precio USD / unidad</th>}
          <th />
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => {
          const ins = insumos.find((x) => x.id === it.insumo_id);
          return (
            <tr key={i}>
              <td>
                <select value={it.insumo_id} onChange={(e) => cambiar(i, { insumo_id: e.target.value })} aria-label={`Insumo ${i + 1}`} required>
                  <option value="">Elegí…</option>
                  {insumos.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nombre} ({x.unidad})
                    </option>
                  ))}
                </select>
              </td>
              <td className="num">
                <input className="compacto" value={it.cantidad} onChange={(e) => cambiar(i, { cantidad: e.target.value })} inputMode="decimal" aria-label={`Cantidad ${i + 1}`} required />
              </td>
              {conPrecio && (
                <td className="num">
                  <input
                    className="compacto"
                    value={it.precio}
                    onChange={(e) => cambiar(i, { precio: e.target.value })}
                    inputMode="decimal"
                    placeholder={ins?.precio_usd != null ? String(ins.precio_usd) : ""}
                    aria-label={`Precio ${i + 1}`}
                  />
                </td>
              )}
              <td>
                {items.length > 1 && (
                  <button type="button" className="enlace peligro" onClick={() => onItems(items.filter((_, j) => j !== i))}>
                    Quitar
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4}>
            <button type="button" className="enlace" onClick={() => onItems([...items, { insumo_id: "", cantidad: "", precio: "" }])}>
              + Agregar renglón
            </button>
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

function itemsValidos(items: FilaItem[]) {
  const out = items.map((i) => ({ insumo_id: i.insumo_id, cantidad: num(i.cantidad), precio_usd: num(i.precio) }));
  if (out.some((i) => !i.insumo_id || !i.cantidad || i.cantidad <= 0)) throw new Error("Revisá los renglones: cada uno necesita insumo y cantidad mayor a cero.");
  return out as { insumo_id: string; cantidad: number; precio_usd: number | null }[];
}

function FormIngreso({ depositos, insumos, onGuardar, onCancelar }: { depositos: Deposito[]; insumos: Insumo[]; onGuardar: (d: Parameters<typeof api.ingresoStock>[0]) => void; onCancelar: () => void }) {
  const [fecha, setFecha] = useState(hoy());
  const [deposito, setDeposito] = useState(depositos[0]?.id ?? "");
  const [proveedor, setProveedor] = useState("");
  const [comprobante, setComprobante] = useState("");
  const [items, setItems] = useState<FilaItem[]>([{ insumo_id: "", cantidad: "", precio: "" }]);
  const [error, setError] = useState<string | null>(null);

  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      onGuardar({ fecha, deposito_id: deposito, proveedor: proveedor || null, comprobante: comprobante || null, items: itemsValidos(items) });
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <form className="tarjeta columna" onSubmit={enviar}>
      <h3>Ingreso de mercadería</h3>
      <div className="formulario-linea">
        <label>
          Fecha
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </label>
        <label>
          Depósito
          <select value={deposito} onChange={(e) => setDeposito(e.target.value)}>
            {depositos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Proveedor
          <input value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
        </label>
        <label>
          Remito / factura
          <input value={comprobante} onChange={(e) => setComprobante(e.target.value)} placeholder="R 0001-00001234" />
        </label>
      </div>
      <ItemsInsumos items={items} onItems={setItems} insumos={insumos} conPrecio />
      <p className="tenue">El precio actualiza el costo promedio ponderado del insumo (se usa en el margen bruto).</p>
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button className="primario">Registrar ingreso</button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormTransferencia({ depositos, insumos, onGuardar, onCancelar }: { depositos: Deposito[]; insumos: Insumo[]; onGuardar: (d: Parameters<typeof api.transferenciaStock>[0]) => void; onCancelar: () => void }) {
  const [fecha, setFecha] = useState(hoy());
  const [origen, setOrigen] = useState(depositos[0]?.id ?? "");
  const [destino, setDestino] = useState(depositos[1]?.id ?? "");
  const [obs, setObs] = useState("");
  const [items, setItems] = useState<FilaItem[]>([{ insumo_id: "", cantidad: "", precio: "" }]);
  const [error, setError] = useState<string | null>(null);
  function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      if (origen === destino) throw new Error("Elegí depósitos distintos.");
      onGuardar({ fecha, origen_id: origen, destino_id: destino, observaciones: obs || null, items: itemsValidos(items).map(({ insumo_id, cantidad }) => ({ insumo_id, cantidad })) });
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <form className="tarjeta columna" onSubmit={enviar}>
      <h3>Transferencia entre depósitos</h3>
      <div className="formulario-linea">
        <label>
          Fecha
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </label>
        <label>
          Desde
          <select value={origen} onChange={(e) => setOrigen(e.target.value)}>
            {depositos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hacia
          <select value={destino} onChange={(e) => setDestino(e.target.value)}>
            {depositos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Observaciones
          <input value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
      </div>
      <ItemsInsumos items={items} onItems={setItems} insumos={insumos} conPrecio={false} />
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button className="primario">Registrar transferencia</button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormAjuste({ depositos, insumos, onGuardar, onCancelar }: { depositos: Deposito[]; insumos: Insumo[]; onGuardar: (d: Parameters<typeof api.ajusteStock>[0]) => void; onCancelar: () => void }) {
  const [fecha, setFecha] = useState(hoy());
  const [deposito, setDeposito] = useState(depositos[0]?.id ?? "");
  const [insumo, setInsumo] = useState("");
  const [sentido, setSentido] = useState<"suma" | "resta">("resta");
  const [cantidad, setCantidad] = useState("");
  const [obs, setObs] = useState("");
  const [error, setError] = useState<string | null>(null);
  function enviar(e: FormEvent) {
    e.preventDefault();
    const n = num(cantidad);
    if (!insumo || !n || n <= 0) {
      setError("Elegí el insumo y una cantidad mayor a cero.");
      return;
    }
    onGuardar({ fecha, deposito_id: deposito, insumo_id: insumo, cantidad: sentido === "suma" ? n : -n, observaciones: obs || null });
  }
  return (
    <form className="tarjeta formulario-linea" onSubmit={enviar}>
      <h3 style={{ width: "100%" }}>Ajuste de inventario</h3>
      <label>
        Fecha
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
      </label>
      <label>
        Depósito
        <select value={deposito} onChange={(e) => setDeposito(e.target.value)}>
          {depositos.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nombre}
            </option>
          ))}
        </select>
      </label>
      <label>
        Insumo
        <select value={insumo} onChange={(e) => setInsumo(e.target.value)} required>
          <option value="">Elegí…</option>
          {insumos.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nombre} ({x.unidad})
            </option>
          ))}
        </select>
      </label>
      <label>
        Tipo
        <select value={sentido} onChange={(e) => setSentido(e.target.value as "suma" | "resta")}>
          <option value="resta">Faltante / rotura (resta)</option>
          <option value="suma">Sobrante (suma)</option>
        </select>
      </label>
      <label>
        Cantidad
        <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" required />
      </label>
      <label>
        Motivo
        <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ej: recuento físico" />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primario">Registrar ajuste</button>
      <button type="button" onClick={onCancelar}>
        Cancelar
      </button>
    </form>
  );
}

function Depositos({ depositos, campos, onCrear, onBorrar, onCerrar }: { depositos: Deposito[]; campos: Establecimiento[]; onCrear: (d: Omit<Deposito, "id">) => void; onBorrar: (id: string) => void; onCerrar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [campo, setCampo] = useState("");
  return (
    <div className="tarjeta columna">
      <h3>Depósitos</h3>
      <ul className="lista-simple">
        {depositos.map((d) => (
          <li key={d.id}>
            <span>
              {d.nombre} <span className="tenue">{campos.find((c) => c.id === d.establecimiento_id)?.nombre ?? ""}</span>
            </span>
            <button className="enlace peligro" onClick={() => window.confirm(`¿Eliminar ${d.nombre}?`) && onBorrar(d.id)}>
              Eliminar
            </button>
          </li>
        ))}
      </ul>
      <form
        className="formulario-linea"
        onSubmit={(e) => {
          e.preventDefault();
          onCrear({ nombre: nombre.trim(), establecimiento_id: campo || null });
          setNombre("");
        }}
      >
        <label>
          Nuevo depósito
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} required placeholder="Ej: Galpón central" />
        </label>
        <label>
          Campo (opcional)
          <select value={campo} onChange={(e) => setCampo(e.target.value)}>
            <option value="">—</option>
            {campos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <button className="primario">Crear depósito</button>
        <button type="button" onClick={onCerrar}>
          Cerrar
        </button>
      </form>
    </div>
  );
}

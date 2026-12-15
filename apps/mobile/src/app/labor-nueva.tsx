import { useMemo, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import { LaborInput, TIPOS_LABOR, type LaborInsumo, type TipoLabor } from "@campolisto/shared";
import { useEstado } from "@/lib/estado";
import { hoy, numero } from "@/lib/fechas";
import { Boton, Campo, colores, MensajeError, Opciones, Pantalla, Tarjeta, Texto } from "@/components/ui";

const NOMBRES_TIPO: Record<TipoLabor, string> = {
  siembra: "Siembra",
  pulverizacion: "Pulverización",
  fertilizacion: "Fertilización",
  cosecha: "Cosecha",
  labranza: "Labranza",
  monitoreo: "Monitoreo",
  otra: "Otra",
};

export default function LaborNueva() {
  const { lote: loteParam, id: idParam } = useLocalSearchParams<{ lote?: string; id?: string }>();
  const { datos, guardarLabor } = useEstado();
  const existente = idParam ? datos.labores.find((l) => l.id === idParam) : undefined;

  const campaniaActual = useMemo(() => {
    const h = hoy();
    return datos.campanias.find((c) => c.fecha_inicio <= h && h <= c.fecha_fin)?.id ?? null;
  }, [datos.campanias]);

  const [loteId, setLoteId] = useState<string | null>(existente?.lote_id ?? loteParam ?? null);
  const [tipo, setTipo] = useState<TipoLabor | null>(existente?.tipo ?? null);
  const [campaniaId, setCampaniaId] = useState<string | null>(existente?.campania_id ?? campaniaActual);
  const [fecha, setFecha] = useState(existente?.fecha ?? hoy());
  const [superficie, setSuperficie] = useState(existente?.superficie_ha?.toString() ?? "");
  const [costo, setCosto] = useState(existente?.costo_usd_ha?.toString() ?? "");
  const [contratista, setContratista] = useState(existente?.contratista ?? "");
  const [observaciones, setObservaciones] = useState(existente?.observaciones ?? "");
  const [insumos, setInsumos] = useState<LaborInsumo[]>(existente?.insumos ?? []);
  const [insumoSel, setInsumoSel] = useState<string | null>(null);
  const [dosis, setDosis] = useState("");
  const [ubicacion, setUbicacion] = useState(existente?.ubicacion ?? null);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lote = datos.lotes.find((l) => l.id === loteId);
  const nombreInsumo = (id: string) => datos.insumos.find((i) => i.id === id);

  async function tomarUbicacion() {
    setBuscandoGps(true);
    setError(null);
    try {
      const permiso = await Location.requestForegroundPermissionsAsync();
      if (!permiso.granted) {
        setError("Sin permiso de ubicación. Podés guardar la labor igual.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUbicacion({ type: "Point", coordinates: [pos.coords.longitude, pos.coords.latitude] });
    } catch {
      setError("No se pudo obtener la ubicación.");
    } finally {
      setBuscandoGps(false);
    }
  }

  function agregarInsumo() {
    const d = numero(dosis);
    if (!insumoSel || d == null) {
      setError("Elegí un insumo y cargá la dosis por hectárea.");
      return;
    }
    setInsumos([...insumos.filter((i) => i.insumo_id !== insumoSel), { insumo_id: insumoSel, dosis_por_ha: d }]);
    setInsumoSel(null);
    setDosis("");
    setError(null);
  }

  async function guardar(eliminar = false) {
    const borrador = {
      id: existente?.id ?? Crypto.randomUUID(),
      lote_id: loteId ?? "",
      campania_id: campaniaId,
      tipo: tipo ?? undefined,
      fecha,
      superficie_ha: numero(superficie),
      costo_usd_ha: numero(costo),
      contratista: contratista.trim() || null,
      observaciones: observaciones.trim() || null,
      ubicacion,
      insumos,
      modificado_en: new Date().toISOString(),
      eliminado: eliminar || undefined,
    };
    const r = LaborInput.safeParse(borrador);
    if (!r.success) {
      const campo = String(r.error.issues[0]?.path[0] ?? "");
      const mensajes: Record<string, string> = {
        lote_id: "Elegí el lote.",
        tipo: "Elegí el tipo de labor.",
        fecha: "La fecha tiene que ser AAAA-MM-DD.",
        superficie_ha: "La superficie tiene que ser mayor a cero.",
      };
      setError(mensajes[campo] ?? `Revisá el campo ${campo}.`);
      return;
    }
    await guardarLabor(r.data);
    router.back();
  }

  return (
    <Pantalla>
      <Opciones
        etiqueta="Lote"
        valor={loteId}
        onCambio={setLoteId}
        opciones={datos.lotes.map((l) => ({ valor: l.id, texto: l.nombre }))}
      />
      <Opciones
        etiqueta="Tipo de labor"
        valor={tipo}
        onCambio={setTipo}
        opciones={TIPOS_LABOR.map((t) => ({ valor: t, texto: NOMBRES_TIPO[t] }))}
      />
      <Opciones
        etiqueta="Campaña"
        valor={campaniaId}
        onCambio={setCampaniaId}
        opciones={datos.campanias.map((c) => ({ valor: c.id, texto: c.nombre }))}
      />
      <Campo etiqueta="Fecha (AAAA-MM-DD)" value={fecha} onChangeText={setFecha} />
      <Campo
        etiqueta={`Superficie trabajada (ha)${lote?.superficie_ha ? ` · lote: ${lote.superficie_ha} ha` : ""}`}
        value={superficie}
        onChangeText={setSuperficie}
        keyboardType="decimal-pad"
        placeholder="Vacío = todo el lote"
      />
      <Campo etiqueta="Costo de la labor (USD/ha)" value={costo} onChangeText={setCosto} keyboardType="decimal-pad" />
      <Campo etiqueta="Contratista" value={contratista} onChangeText={setContratista} placeholder="Opcional" />

      <Tarjeta>
        <Texto>Insumos aplicados</Texto>
        {insumos.length === 0 && <Texto tenue>Ninguno</Texto>}
        {insumos.map((i) => {
          const ins = nombreInsumo(i.insumo_id);
          return (
            <View key={i.insumo_id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Texto>
                {ins?.nombre ?? "Insumo"}: {i.dosis_por_ha} {ins?.unidad ?? ""}/ha
              </Texto>
              <Boton titulo="Quitar" variante="secundario" onPress={() => setInsumos(insumos.filter((x) => x.insumo_id !== i.insumo_id))} />
            </View>
          );
        })}
        <Opciones
          etiqueta="Agregar insumo"
          valor={insumoSel}
          onCambio={setInsumoSel}
          opciones={datos.insumos.map((i) => ({ valor: i.id, texto: `${i.nombre} (${i.unidad})` }))}
        />
        {insumoSel && (
          <>
            <Campo etiqueta="Dosis por hectárea" value={dosis} onChangeText={setDosis} keyboardType="decimal-pad" />
            <Boton titulo="Agregar" variante="secundario" onPress={agregarInsumo} />
          </>
        )}
      </Tarjeta>

      <Campo etiqueta="Observaciones" value={observaciones} onChangeText={setObservaciones} multiline style={{ minHeight: 80 }} />

      <Tarjeta>
        <Texto>Ubicación</Texto>
        <Texto tenue>
          {ubicacion ? `${ubicacion.coordinates[1].toFixed(5)}, ${ubicacion.coordinates[0].toFixed(5)}` : "Sin registrar"}
        </Texto>
        <Boton titulo="Tomar ubicación GPS" variante="secundario" onPress={tomarUbicacion} cargando={buscandoGps} />
      </Tarjeta>

      <MensajeError>{error}</MensajeError>
      <Boton titulo="Guardar labor" onPress={() => guardar()} />
      {existente && <Boton titulo="Eliminar labor" variante="secundario" onPress={() => guardar(true)} />}
      <Texto tenue>Se guarda en el teléfono y se sube sola cuando haya señal.</Texto>
    </Pantalla>
  );
}

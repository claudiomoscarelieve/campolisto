import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import { INTENSIDADES, MonitoreoInput, TIPOS_HALLAZGO, type ArchivoInfo, type Hallazgo, type Intensidad, type TipoHallazgo } from "@campolisto/shared";
import { useEstado } from "@/lib/estado";
import { hoy } from "@/lib/fechas";
import { api, API_URL } from "@/lib/api";
import { tomarFoto } from "@/lib/fotos";
import { ESTADOS_FENOLOGICOS, NOMBRES_HALLAZGO, NOMBRES_INTENSIDAD, SUGERENCIAS_HALLAZGO } from "@/lib/agro";
import type { FotoPendiente } from "@/lib/tipos";
import { Boton, Campo, colores, MensajeError, Opciones, Pantalla, Tarjeta, Texto } from "@/components/ui";

export default function MonitoreoNuevo() {
  const { id: idParam, lote: loteParam } = useLocalSearchParams<{ id?: string; lote?: string }>();
  const { datos, sesion, guardarMonitoreo, fotosPendientes } = useEstado();
  const existente = idParam ? datos.monitoreos.find((m) => m.id === idParam) : undefined;
  const id = useMemo(() => existente?.id ?? Crypto.randomUUID(), [existente?.id]);

  const campaniaActual = useMemo(() => {
    const h = hoy();
    return datos.campanias.find((c) => c.fecha_inicio <= h && h <= c.fecha_fin)?.id ?? null;
  }, [datos.campanias]);

  const [loteId, setLoteId] = useState<string | null>(existente?.lote_id ?? loteParam ?? null);
  const [fecha, setFecha] = useState(existente?.fecha ?? hoy());
  const [estado, setEstado] = useState(existente?.estado_fenologico ?? "");
  const [hallazgos, setHallazgos] = useState<Hallazgo[]>(existente?.hallazgos ?? []);
  const [observaciones, setObservaciones] = useState(existente?.observaciones ?? "");
  const [ubicacion, setUbicacion] = useState(existente?.ubicacion ?? null);
  const [fotosNuevas, setFotosNuevas] = useState<FotoPendiente[]>([]);
  const [fotosServidor, setFotosServidor] = useState<ArchivoInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [buscandoGps, setBuscandoGps] = useState(false);

  // Formulario de un hallazgo
  const [hTipo, setHTipo] = useState<TipoHallazgo | null>(null);
  const [hNombre, setHNombre] = useState("");
  const [hIntensidad, setHIntensidad] = useState<Intensidad | null>(null);
  const [hNotas, setHNotas] = useState("");

  const fotosLocales = [...fotosPendientes.filter((f) => f.entidad_id === id), ...fotosNuevas];

  // Fotos ya subidas (si hay conexión)
  useEffect(() => {
    if (!existente || !sesion) return;
    api.archivos(sesion.token, "monitoreo", existente.id).then(setFotosServidor).catch(() => {});
  }, [existente, sesion]);

  // Ubicación automática al abrir uno nuevo (en el lote se monitorea caminando)
  useEffect(() => {
    if (!existente) tomarUbicacion(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function tomarUbicacion(silencioso = false) {
    setBuscandoGps(true);
    try {
      const permiso = await Location.requestForegroundPermissionsAsync();
      if (!permiso.granted) {
        if (!silencioso) setError("Sin permiso de ubicación.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUbicacion({ type: "Point", coordinates: [pos.coords.longitude, pos.coords.latitude] });
    } catch {
      if (!silencioso) setError("No se pudo obtener la ubicación.");
    } finally {
      setBuscandoGps(false);
    }
  }

  async function agregarFoto(origen: "camara" | "galeria") {
    setError(null);
    try {
      const f = await tomarFoto(origen);
      if (!f) return;
      setFotosNuevas((x) => [...x, { id: f.id, entidad: "monitoreo", entidad_id: id, uri: f.uri, nombre: `monitoreo-${fecha}-${x.length + 1}.jpg`, tipo_mime: "image/jpeg" }]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function agregarHallazgo() {
    if (!hTipo || !hNombre.trim() || !hIntensidad) {
      setError("Para agregar el hallazgo elegí tipo, nombre e intensidad.");
      return;
    }
    setHallazgos([...hallazgos, { tipo: hTipo, nombre: hNombre.trim(), intensidad: hIntensidad, notas: hNotas.trim() || null }]);
    setHTipo(null);
    setHNombre("");
    setHIntensidad(null);
    setHNotas("");
    setError(null);
  }

  async function guardar(eliminar = false) {
    const r = MonitoreoInput.safeParse({
      id,
      lote_id: loteId ?? "",
      campania_id: existente?.campania_id ?? campaniaActual,
      fecha,
      estado_fenologico: estado.trim() || null,
      hallazgos,
      observaciones: observaciones.trim() || null,
      ubicacion,
      modificado_en: new Date().toISOString(),
      eliminado: eliminar || undefined,
    });
    if (!r.success) {
      const campo = String(r.error.issues[0]?.path[0] ?? "");
      setError(({ lote_id: "Elegí el lote.", fecha: "La fecha tiene que ser AAAA-MM-DD." } as Record<string, string>)[campo] ?? `Revisá el campo ${campo}.`);
      return;
    }
    if (!eliminar && !hallazgos.length && !observaciones.trim() && !fotosLocales.length) {
      setError("Cargá al menos un hallazgo, una foto o una observación.");
      return;
    }
    await guardarMonitoreo(r.data, eliminar ? [] : fotosNuevas);
    router.back();
  }

  return (
    <Pantalla>
      <Opciones etiqueta="Lote" valor={loteId} onCambio={setLoteId} opciones={datos.lotes.map((l) => ({ valor: l.id, texto: l.nombre }))} />
      <Campo etiqueta="Fecha (AAAA-MM-DD)" value={fecha} onChangeText={setFecha} />
      <Opciones
        etiqueta="Estado del cultivo"
        valor={ESTADOS_FENOLOGICOS.includes(estado) ? estado : null}
        onCambio={(v) => setEstado(v === estado ? "" : v)}
        opciones={ESTADOS_FENOLOGICOS.map((e) => ({ valor: e, texto: e }))}
      />
      <Campo etiqueta="Otro estado" value={ESTADOS_FENOLOGICOS.includes(estado) ? "" : estado} onChangeText={setEstado} placeholder="Opcional" />

      <Tarjeta>
        <Texto>Hallazgos</Texto>
        {hallazgos.length === 0 && <Texto tenue>Ninguno todavía.</Texto>}
        {hallazgos.map((h, i) => (
          <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Texto color={h.intensidad === "alta" ? colores.error : h.intensidad === "media" ? colores.alerta : undefined}>
                {NOMBRES_HALLAZGO[h.tipo]}: {h.nombre} · {NOMBRES_INTENSIDAD[h.intensidad]}
              </Texto>
              {h.notas && <Texto tenue>{h.notas}</Texto>}
            </View>
            <Boton titulo="Quitar" variante="secundario" onPress={() => setHallazgos(hallazgos.filter((_, j) => j !== i))} />
          </View>
        ))}
        <Opciones etiqueta="Tipo" valor={hTipo} onCambio={(v) => { setHTipo(v); setHNombre(""); }} opciones={TIPOS_HALLAZGO.map((t) => ({ valor: t, texto: NOMBRES_HALLAZGO[t] }))} />
        {hTipo && (
          <>
            <Opciones
              etiqueta="¿Qué se encontró?"
              valor={SUGERENCIAS_HALLAZGO[hTipo].includes(hNombre) ? hNombre : null}
              onCambio={setHNombre}
              opciones={SUGERENCIAS_HALLAZGO[hTipo].map((n) => ({ valor: n, texto: n }))}
            />
            <Campo etiqueta="Otro nombre" value={SUGERENCIAS_HALLAZGO[hTipo].includes(hNombre) ? "" : hNombre} onChangeText={setHNombre} />
            <Opciones etiqueta="Intensidad" valor={hIntensidad} onCambio={setHIntensidad} opciones={INTENSIDADES.map((x) => ({ valor: x, texto: NOMBRES_INTENSIDAD[x] }))} />
            <Campo etiqueta="Notas del hallazgo" value={hNotas} onChangeText={setHNotas} placeholder="Ej: 3 chinches por metro, manchones en la loma" />
            <Boton titulo="Agregar hallazgo" variante="secundario" onPress={agregarHallazgo} />
          </>
        )}
      </Tarjeta>

      <Tarjeta>
        <Texto>Fotos</Texto>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {fotosServidor.map((f) => (
            <Image
              key={f.id}
              source={{ uri: `${API_URL}/archivos/${f.id}`, headers: { authorization: `Bearer ${sesion?.token ?? ""}` } }}
              style={{ width: 90, height: 90, borderRadius: 8 }}
            />
          ))}
          {fotosLocales.map((f) => (
            <Pressable key={f.id} onLongPress={() => setFotosNuevas((x) => x.filter((y) => y.id !== f.id))}>
              <Image source={{ uri: f.uri }} style={{ width: 90, height: 90, borderRadius: 8, borderWidth: 2, borderColor: colores.alerta }} />
            </Pressable>
          ))}
        </View>
        {fotosLocales.length > 0 && <Texto tenue>Las fotos con borde naranja todavía no se subieron.</Texto>}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Boton titulo="Sacar foto" variante="secundario" onPress={() => agregarFoto("camara")} />
          </View>
          <View style={{ flex: 1 }}>
            <Boton titulo="Galería" variante="secundario" onPress={() => agregarFoto("galeria")} />
          </View>
        </View>
      </Tarjeta>

      <Campo etiqueta="Observaciones" value={observaciones} onChangeText={setObservaciones} multiline style={{ minHeight: 80 }} />

      <Tarjeta>
        <Texto>Ubicación</Texto>
        <Texto tenue>{ubicacion ? `${ubicacion.coordinates[1].toFixed(5)}, ${ubicacion.coordinates[0].toFixed(5)}` : buscandoGps ? "Buscando…" : "Sin registrar"}</Texto>
        <Boton titulo="Actualizar ubicación GPS" variante="secundario" onPress={() => tomarUbicacion()} cargando={buscandoGps} />
      </Tarjeta>

      <MensajeError>{error}</MensajeError>
      <Boton titulo="Guardar monitoreo" onPress={() => guardar()} />
      {existente && <Boton titulo="Eliminar monitoreo" variante="secundario" onPress={() => guardar(true)} />}
      <Texto tenue>Se guarda en el teléfono y se sube solo (con las fotos) cuando haya señal.</Texto>
    </Pantalla>
  );
}

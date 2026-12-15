import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import { LluviaInput } from "@campolisto/shared";
import { useEstado } from "@/lib/estado";
import { hoy, numero } from "@/lib/fechas";
import { Boton, Campo, MensajeError, Opciones, Pantalla, Texto } from "@/components/ui";

export default function LluviaNueva() {
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  const { datos, guardarLluvia } = useEstado();
  const existente = idParam ? datos.lluvias.find((l) => l.id === idParam) : undefined;

  const [estId, setEstId] = useState<string | null>(
    existente?.establecimiento_id ?? (datos.establecimientos.length === 1 ? datos.establecimientos[0].id : null),
  );
  const [fecha, setFecha] = useState(existente?.fecha ?? hoy());
  const [mm, setMm] = useState(existente?.mm.toString() ?? "");
  const [observaciones, setObservaciones] = useState(existente?.observaciones ?? "");
  const [error, setError] = useState<string | null>(null);

  async function guardar(eliminar = false) {
    const r = LluviaInput.safeParse({
      id: existente?.id ?? Crypto.randomUUID(),
      establecimiento_id: estId ?? "",
      fecha,
      mm: numero(mm),
      observaciones: observaciones.trim() || null,
      modificado_en: new Date().toISOString(),
      eliminado: eliminar || undefined,
    });
    if (!r.success) {
      const campo = String(r.error.issues[0]?.path[0] ?? "");
      setError(
        ({ establecimiento_id: "Elegí el campo.", fecha: "La fecha tiene que ser AAAA-MM-DD.", mm: "Cargá los milímetros." } as Record<string, string>)[campo] ??
          `Revisá el campo ${campo}.`,
      );
      return;
    }
    await guardarLluvia(r.data);
    router.back();
  }

  return (
    <Pantalla>
      <Opciones
        etiqueta="Campo"
        valor={estId}
        onCambio={setEstId}
        opciones={datos.establecimientos.map((e) => ({ valor: e.id, texto: e.nombre }))}
      />
      <Campo etiqueta="Fecha (AAAA-MM-DD)" value={fecha} onChangeText={setFecha} />
      <Campo etiqueta="Milímetros" value={mm} onChangeText={setMm} keyboardType="decimal-pad" autoFocus={!existente} />
      <Campo etiqueta="Observaciones" value={observaciones} onChangeText={setObservaciones} placeholder="Opcional (ej: con granizo)" />
      <MensajeError>{error}</MensajeError>
      <Boton titulo="Guardar" onPress={() => guardar()} />
      {existente && <Boton titulo="Eliminar registro" variante="secundario" onPress={() => guardar(true)} />}
      <Texto tenue>Se guarda en el teléfono y se sube sola cuando haya señal.</Texto>
    </Pantalla>
  );
}

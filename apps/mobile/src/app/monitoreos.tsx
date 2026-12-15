import { router } from "expo-router";
import { useEstado } from "@/lib/estado";
import { NOMBRES_HALLAZGO } from "@/lib/agro";
import { Boton, colores, Pantalla, Tarjeta, Texto } from "@/components/ui";

export default function Monitoreos() {
  const { datos, esPendiente, fotosPendientes } = useEstado();
  const lotes = new Map(datos.lotes.map((l) => [l.id, l.nombre]));
  const lista = datos.monitoreos.filter((m) => !m.eliminado_en).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.modificado_en.localeCompare(a.modificado_en));

  return (
    <Pantalla>
      <Boton titulo="+ Nuevo monitoreo" onPress={() => router.push("/monitoreo-nuevo")} />
      {lista.length === 0 && <Texto tenue>Todavía no hay monitoreos.</Texto>}
      {lista.map((m) => {
        const alta = m.hallazgos.some((h) => h.intensidad === "alta");
        const fotos = (m.cantidad_fotos ?? 0) + fotosPendientes.filter((f) => f.entidad_id === m.id).length;
        return (
          <Tarjeta key={m.id} onPress={() => router.push({ pathname: "/monitoreo-nuevo", params: { id: m.id } })}>
            <Texto>
              {m.fecha} · {lotes.get(m.lote_id) ?? "Lote"}
              {m.estado_fenologico ? ` · ${m.estado_fenologico}` : ""}
            </Texto>
            <Texto tenue color={alta ? colores.error : undefined}>
              {m.hallazgos.map((h) => `${NOMBRES_HALLAZGO[h.tipo]}: ${h.nombre} (${h.intensidad})`).join(" · ") || "Sin hallazgos"}
            </Texto>
            {fotos > 0 && <Texto tenue>{fotos} foto(s)</Texto>}
            {esPendiente(m.id) && <Texto color={colores.alerta}>Sin subir</Texto>}
          </Tarjeta>
        );
      })}
    </Pantalla>
  );
}

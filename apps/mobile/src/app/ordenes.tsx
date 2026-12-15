import { router } from "expo-router";
import { useEstado } from "@/lib/estado";
import { NOMBRES_ESTADO, NOMBRES_TIPO } from "@/lib/nombres";
import { colores, Pantalla, Tarjeta, Texto } from "@/components/ui";

export default function Ordenes() {
  const { datos } = useEstado();
  // Lotes hechos desde este teléfono que todavía no llegaron al servidor también cuentan
  const hechosLocales = new Set(datos.labores.filter((l) => l.orden_id && !l.eliminado_en).map((l) => `${l.orden_id}:${l.lote_id}`));
  const abiertas = datos.ordenes
    .filter((o) => !o.eliminado_en && (o.estado === "pendiente" || o.estado === "en_curso"))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  return (
    <Pantalla>
      {abiertas.length === 0 && <Texto tenue>No hay órdenes de trabajo pendientes.</Texto>}
      {abiertas.map((o) => {
        const hechos = o.lotes.filter((l) => l.realizada || hechosLocales.has(`${o.id}:${l.lote_id}`)).length;
        return (
          <Tarjeta key={o.id} onPress={() => router.push({ pathname: "/orden", params: { id: o.id } })}>
            <Texto>
              N° {o.numero} · {NOMBRES_TIPO[o.tipo]} · {o.fecha}
            </Texto>
            <Texto tenue>
              {o.lotes.map((l) => l.lote).join(", ")} · {o.superficie_ha.toLocaleString("es-AR")} ha
            </Texto>
            <Texto color={hechos ? colores.alerta : colores.gris}>
              {NOMBRES_ESTADO[hechos === 0 ? "pendiente" : hechos === o.lotes.length ? "completada" : "en_curso"]} · {hechos}/{o.lotes.length} lotes
            </Texto>
          </Tarjeta>
        );
      })}
    </Pantalla>
  );
}

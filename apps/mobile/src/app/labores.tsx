import { router } from "expo-router";
import { useEstado } from "@/lib/estado";
import { colores, Pantalla, Tarjeta, Texto } from "@/components/ui";

export default function Labores() {
  const { datos, esPendiente } = useEstado();
  const lotes = new Map(datos.lotes.map((l) => [l.id, l.nombre]));
  const labores = datos.labores
    .filter((l) => !l.eliminado_en)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.modificado_en.localeCompare(a.modificado_en));

  return (
    <Pantalla>
      {labores.length === 0 && <Texto tenue>No hay labores cargadas.</Texto>}
      {labores.map((l) => (
        <Tarjeta key={l.id} onPress={() => router.push({ pathname: "/labor-nueva", params: { id: l.id } })}>
          <Texto>
            {l.fecha} · {l.tipo} · {lotes.get(l.lote_id) ?? "Lote"}
          </Texto>
          {(l.contratista || l.costo_usd_ha != null) && (
            <Texto tenue>{[l.contratista, l.costo_usd_ha != null ? `USD ${l.costo_usd_ha}/ha` : null].filter(Boolean).join(" · ")}</Texto>
          )}
          {esPendiente(l.id) && <Texto color={colores.alerta}>Sin subir</Texto>}
        </Tarjeta>
      ))}
    </Pantalla>
  );
}

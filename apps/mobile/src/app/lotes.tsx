import { router } from "expo-router";
import { useEstado } from "@/lib/estado";
import { Pantalla, Tarjeta, Texto, Titulo } from "@/components/ui";

const ha = (n: number | null) => (n == null ? "sin superficie" : `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ha`);

export default function Lotes() {
  const { datos } = useEstado();
  const establecimientos = [...datos.establecimientos].sort((a, b) => a.nombre.localeCompare(b.nombre));

  return (
    <Pantalla>
      {establecimientos.length === 0 && (
        <Texto tenue>Todavía no hay campos cargados. Los lotes se dibujan desde la web y llegan acá al sincronizar.</Texto>
      )}
      {establecimientos.map((est) => {
        const lotes = datos.lotes.filter((l) => l.establecimiento_id === est.id).sort((a, b) => a.nombre.localeCompare(b.nombre));
        return (
          <Tarjeta key={est.id}>
            <Titulo>{est.nombre}</Titulo>
            {est.localidad && <Texto tenue>{[est.localidad, est.provincia].filter(Boolean).join(", ")}</Texto>}
            {lotes.map((l) => {
              const ultima = datos.labores
                .filter((x) => x.lote_id === l.id && !x.eliminado_en)
                .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
              return (
                <Tarjeta key={l.id} onPress={() => router.push({ pathname: "/labor-nueva", params: { lote: l.id } })}>
                  <Texto>
                    {l.nombre} · {ha(l.superficie_ha)}
                  </Texto>
                  <Texto tenue>{ultima ? `Última labor: ${ultima.tipo} (${ultima.fecha})` : "Sin labores"}</Texto>
                </Tarjeta>
              );
            })}
          </Tarjeta>
        );
      })}
    </Pantalla>
  );
}

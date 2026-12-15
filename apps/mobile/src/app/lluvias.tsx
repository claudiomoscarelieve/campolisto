import { router } from "expo-router";
import { useEstado } from "@/lib/estado";
import { colores, Pantalla, Tarjeta, Texto, Titulo } from "@/components/ui";

export default function Lluvias() {
  const { datos, esPendiente } = useEstado();
  const lluvias = datos.lluvias.filter((l) => !l.eliminado_en).sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <Pantalla>
      {datos.establecimientos.map((est) => {
        const propias = lluvias.filter((l) => l.establecimiento_id === est.id);
        const anio = new Date().getFullYear().toString();
        const acumulado = propias.filter((l) => l.fecha.startsWith(anio)).reduce((a, l) => a + l.mm, 0);
        return (
          <Tarjeta key={est.id}>
            <Titulo>{est.nombre}</Titulo>
            <Texto tenue>
              Acumulado {anio}: {acumulado.toLocaleString("es-AR")} mm
            </Texto>
            {propias.length === 0 && <Texto tenue>Sin registros.</Texto>}
            {propias.map((l) => (
              <Tarjeta key={l.id} onPress={() => router.push({ pathname: "/lluvia-nueva", params: { id: l.id } })}>
                <Texto>
                  {l.fecha} · {l.mm} mm
                </Texto>
                {l.observaciones && <Texto tenue>{l.observaciones}</Texto>}
                {esPendiente(l.id) && <Texto color={colores.alerta}>Sin subir</Texto>}
              </Tarjeta>
            ))}
          </Tarjeta>
        );
      })}
    </Pantalla>
  );
}

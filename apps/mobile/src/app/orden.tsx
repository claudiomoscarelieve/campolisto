import { router, useLocalSearchParams } from "expo-router";
import { useEstado } from "@/lib/estado";
import { NOMBRES_TIPO } from "@/lib/nombres";
import { colores, Pantalla, Tarjeta, Texto, Titulo } from "@/components/ui";

const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

export default function Orden() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { datos, esPendiente } = useEstado();
  const o = datos.ordenes.find((x) => x.id === id);
  if (!o) return <Pantalla><Texto tenue>Orden no encontrada. Sincronizá para actualizar.</Texto></Pantalla>;

  const laborLocal = (loteId: string) => datos.labores.find((l) => l.orden_id === o.id && l.lote_id === loteId && !l.eliminado_en);

  return (
    <Pantalla>
      <Titulo>
        N° {o.numero} · {NOMBRES_TIPO[o.tipo]}
      </Titulo>
      <Texto tenue>
        Programada para el {o.fecha}
        {o.contratista ? ` · ${o.contratista}` : ""}
      </Texto>
      {o.instrucciones && (
        <Tarjeta>
          <Texto>Instrucciones</Texto>
          <Texto tenue>{o.instrucciones}</Texto>
        </Tarjeta>
      )}

      {o.insumos.length > 0 && (
        <Tarjeta>
          <Texto>Insumos{o.deposito ? ` · retirar de ${o.deposito}` : ""}</Texto>
          {o.insumos.map((i) => (
            <Texto key={i.insumo_id} tenue>
              {i.insumo}: {fmt(i.dosis_por_ha)} {i.unidad}/ha · total {fmt(i.total)} {i.unidad}
            </Texto>
          ))}
        </Tarjeta>
      )}

      <Texto>Tocá un lote para registrar la labor hecha:</Texto>
      {o.lotes.map((l) => {
        const local = laborLocal(l.lote_id);
        const hecho = l.realizada || !!local;
        return (
          <Tarjeta
            key={l.lote_id}
            onPress={() =>
              router.push(
                local
                  ? { pathname: "/labor-nueva", params: { id: local.id } }
                  : { pathname: "/labor-nueva", params: { orden: o.id, lote: l.lote_id } },
              )
            }
          >
            <Texto>
              {hecho ? "✓ " : "○ "}
              {l.lote} · {fmt(l.superficie_ha)} ha
            </Texto>
            {hecho ? (
              <Texto color={local && esPendiente(local.id) ? colores.alerta : colores.verde}>
                Hecho el {local?.fecha ?? l.fecha_realizada}
                {local && esPendiente(local.id) ? " · sin subir" : ""}
              </Texto>
            ) : (
              <Texto tenue>Pendiente</Texto>
            )}
          </Tarjeta>
        );
      })}
    </Pantalla>
  );
}

import { useEstado } from "@/lib/estado";
import { colores, Pantalla, Tarjeta, Texto, Titulo } from "@/components/ui";

export default function Stock() {
  const { datos, ultimaSync, cantidadPendientes } = useEstado();
  const porDeposito = new Map<string, typeof datos.stock>();
  for (const s of datos.stock) porDeposito.set(s.deposito, [...(porDeposito.get(s.deposito) ?? []), s]);

  return (
    <Pantalla>
      <Texto tenue>
        Existencias a la última sincronización
        {ultimaSync ? ` (${new Date(ultimaSync).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })})` : ""}.
        {cantidadPendientes > 0 ? " Las labores sin subir todavía no están descontadas." : ""}
      </Texto>
      {porDeposito.size === 0 && <Texto tenue>Sin existencias registradas.</Texto>}
      {[...porDeposito.entries()].map(([deposito, filas]) => (
        <Tarjeta key={deposito}>
          <Titulo>{deposito}</Titulo>
          {filas.map((s) => (
            <Texto key={s.insumo_id} color={s.cantidad < 0 ? colores.error : undefined}>
              {s.insumo}: {s.cantidad.toLocaleString("es-AR", { maximumFractionDigits: 2 })} {s.unidad}
            </Texto>
          ))}
        </Tarjeta>
      ))}
    </Pantalla>
  );
}

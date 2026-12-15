import { ActivityIndicator, Alert, Platform, View } from "react-native";
import { Redirect, router } from "expo-router";
import { useEstado } from "@/lib/estado";
import { Boton, colores, Pantalla, Tarjeta, Texto, Titulo } from "@/components/ui";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function confirmar(mensaje: string, accion: () => void) {
  if (Platform.OS === "web") {
    if (globalThis.confirm?.(mensaje)) accion();
    return;
  }
  Alert.alert("Cerrar sesión", mensaje, [
    { text: "Cancelar", style: "cancel" },
    { text: "Salir", style: "destructive", onPress: accion },
  ]);
}

export default function Inicio() {
  const e = useEstado();

  if (e.cargando) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color={colores.verde} />
      </View>
    );
  }
  if (!e.sesion) return <Redirect href="/login" />;

  const ordenesAbiertas = e.datos.ordenes.filter((o) => !o.eliminado_en && (o.estado === "pendiente" || o.estado === "en_curso")).length;
  const superficie = e.datos.lotes.reduce((a, l) => a + (l.superficie_ha ?? 0), 0);
  const estadoSync = e.sincronizando
    ? "Sincronizando…"
    : e.cantidadPendientes > 0
      ? `${e.cantidadPendientes} cambio(s) sin subir`
      : "Todo sincronizado";

  return (
    <Pantalla>
      <Titulo>Hola, {e.sesion.nombre.split(" ")[0]}</Titulo>

      <Tarjeta>
        <Texto color={e.cantidadPendientes ? colores.alerta : colores.verde}>{estadoSync}</Texto>
        {e.ultimaSync && <Texto tenue>Última sincronización: {new Date(e.ultimaSync).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}</Texto>}
        {e.ultimoError && <Texto color={colores.error}>{e.ultimoError}</Texto>}
        {e.rechazos.length > 0 && (
          <Texto color={colores.error}>
            {e.rechazos.length} registro(s) rechazados por el servidor. Último: {e.rechazos[e.rechazos.length - 1].motivo}
          </Texto>
        )}
      </Tarjeta>

      <Boton titulo="+ Cargar labor" onPress={() => router.push("/labor-nueva")} />
      <Boton titulo="+ Monitoreo (plagas, malezas)" onPress={() => router.push("/monitoreo-nuevo")} />
      <Boton titulo="+ Registrar lluvia" onPress={() => router.push("/lluvia-nueva")} />

      <Tarjeta onPress={() => router.push("/ordenes")}>
        <Texto>Órdenes de trabajo</Texto>
        <Texto tenue>{plural(ordenesAbiertas, "pendiente", "pendientes")}</Texto>
      </Tarjeta>
      <Tarjeta onPress={() => router.push("/lotes")}>
        <Texto>Lotes</Texto>
        <Texto tenue>
          {plural(e.datos.lotes.length, "lote", "lotes")} · {superficie.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ha
        </Texto>
      </Tarjeta>
      <Tarjeta onPress={() => router.push("/labores")}>
        <Texto>Labores</Texto>
        <Texto tenue>{plural(e.datos.labores.length, "registrada", "registradas")}</Texto>
      </Tarjeta>
      <Tarjeta onPress={() => router.push("/monitoreos")}>
        <Texto>Monitoreos</Texto>
        <Texto tenue>{plural(e.datos.monitoreos.length, "registrado", "registrados")}</Texto>
      </Tarjeta>
      <Tarjeta onPress={() => router.push("/lluvias")}>
        <Texto>Lluvias</Texto>
        <Texto tenue>{plural(e.datos.lluvias.length, "registro", "registros")}</Texto>
      </Tarjeta>
      <Tarjeta onPress={() => router.push("/stock")}>
        <Texto>Stock de insumos</Texto>
        <Texto tenue>{plural(e.datos.depositos.length, "depósito", "depósitos")}</Texto>
      </Tarjeta>

      <Boton titulo="Sincronizar ahora" variante="secundario" onPress={e.sincronizarAhora} cargando={e.sincronizando} />
      <Boton
        titulo="Cerrar sesión"
        variante="secundario"
        onPress={() =>
          confirmar(
            e.cantidadPendientes
              ? `Tenés ${e.cantidadPendientes} cambio(s) sin subir que se van a perder. ¿Salir igual?`
              : "¿Cerrar sesión en este teléfono?",
            e.salir,
          )
        }
      />
    </Pantalla>
  );
}

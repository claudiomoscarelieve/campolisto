import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ProveedorEstado } from "@/lib/estado";
import { colores } from "@/components/ui";

export default function Layout() {
  return (
    <ProveedorEstado>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colores.verde },
          headerTintColor: colores.blanco,
          headerTitleStyle: { fontWeight: "700" },
          contentStyle: { backgroundColor: colores.fondo },
        }}
      >
        <Stack.Screen name="index" options={{ title: "CampoListo" }} />
        <Stack.Screen name="login" options={{ title: "Ingresar", headerBackVisible: false }} />
        <Stack.Screen name="lotes" options={{ title: "Lotes" }} />
        <Stack.Screen name="labores" options={{ title: "Labores" }} />
        <Stack.Screen name="labor-nueva" options={{ title: "Nueva labor", presentation: "modal" }} />
        <Stack.Screen name="lluvias" options={{ title: "Lluvias" }} />
        <Stack.Screen name="ordenes" options={{ title: "Órdenes de trabajo" }} />
        <Stack.Screen name="orden" options={{ title: "Orden de trabajo" }} />
        <Stack.Screen name="stock" options={{ title: "Stock de insumos" }} />
        <Stack.Screen name="monitoreos" options={{ title: "Monitoreos" }} />
        <Stack.Screen name="monitoreo-nuevo" options={{ title: "Monitoreo", presentation: "modal" }} />
        <Stack.Screen name="lluvia-nueva" options={{ title: "Registrar lluvia", presentation: "modal" }} />
      </Stack>
    </ProveedorEstado>
  );
}

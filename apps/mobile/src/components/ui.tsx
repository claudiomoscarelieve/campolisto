import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

export const colores = {
  verde: "#2E7D32",
  verdeClaro: "#E8F5E9",
  tierra: "#6D4C41",
  texto: "#1B1B1B",
  gris: "#6B6B6B",
  borde: "#D9D9D9",
  fondo: "#F7F7F5",
  blanco: "#FFFFFF",
  alerta: "#B26A00",
  error: "#C62828",
};

export function Pantalla({ children }: { children: ReactNode }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colores.fondo }} contentContainerStyle={estilos.pantalla} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Titulo({ children }: { children: ReactNode }) {
  return <Text style={estilos.titulo}>{children}</Text>;
}

export function Texto({ children, tenue, color }: { children: ReactNode; tenue?: boolean; color?: string }) {
  return <Text style={[estilos.texto, tenue && { color: colores.gris }, color ? { color } : null]}>{children}</Text>;
}

export function Tarjeta({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [estilos.tarjeta, pressed && { opacity: 0.7 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={estilos.tarjeta}>{children}</View>;
}

export function Boton({
  titulo,
  onPress,
  variante = "primario",
  cargando,
  deshabilitado,
}: {
  titulo: string;
  onPress: () => void;
  variante?: "primario" | "secundario";
  cargando?: boolean;
  deshabilitado?: boolean;
}) {
  const primario = variante === "primario";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={cargando || deshabilitado}
      style={({ pressed }) => [
        estilos.boton,
        primario ? { backgroundColor: colores.verde } : { backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.verde },
        (pressed || deshabilitado) && { opacity: 0.6 },
      ]}
    >
      {cargando ? (
        <ActivityIndicator color={primario ? colores.blanco : colores.verde} />
      ) : (
        <Text style={[estilos.botonTexto, { color: primario ? colores.blanco : colores.verde }]}>{titulo}</Text>
      )}
    </Pressable>
  );
}

export function Campo({ etiqueta, style, ...props }: TextInputProps & { etiqueta: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <TextInput placeholderTextColor={colores.gris} style={[estilos.input, style]} {...props} />
    </View>
  );
}

/** Selector de una opción con "chips" (sirve sin teclado, con guantes y al sol). */
export function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
}: {
  etiqueta: string;
  opciones: { valor: T; texto: string }[];
  valor: T | null;
  onCambio: (v: T) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <View style={estilos.chips}>
        {opciones.length === 0 && <Texto tenue>Sin opciones. Sincronizá para bajar los datos.</Texto>}
        {opciones.map((o) => {
          const activo = o.valor === valor;
          return (
            <Pressable
              key={o.valor}
              onPress={() => onCambio(o.valor)}
              style={[estilos.chip, activo && { backgroundColor: colores.verde, borderColor: colores.verde }]}
            >
              <Text style={{ color: activo ? colores.blanco : colores.texto, fontSize: 15 }}>{o.texto}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function MensajeError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Text style={{ color: colores.error, fontSize: 15 }}>{children}</Text>;
}

const estilos = StyleSheet.create({
  pantalla: { padding: 16, gap: 14, paddingBottom: 40 },
  titulo: { fontSize: 22, fontWeight: "700", color: colores.texto },
  texto: { fontSize: 16, color: colores.texto },
  tarjeta: { backgroundColor: colores.blanco, borderRadius: 12, padding: 14, gap: 4, borderWidth: 1, borderColor: colores.borde },
  boton: { minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  botonTexto: { fontSize: 17, fontWeight: "600" },
  etiqueta: { fontSize: 14, fontWeight: "600", color: colores.gris },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 17,
    backgroundColor: colores.blanco,
    color: colores.texto,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colores.borde, backgroundColor: colores.blanco },
});

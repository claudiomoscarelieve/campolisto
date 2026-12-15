import { useState } from "react";
import { Redirect } from "expo-router";
import { useEstado } from "@/lib/estado";
import { API_URL } from "@/lib/api";
import { Boton, Campo, MensajeError, Pantalla, Texto, Titulo } from "@/components/ui";

export default function Login() {
  const { sesion, ingresar } = useEstado();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sesion) return <Redirect href="/" />;

  async function enviar() {
    setCargando(true);
    setError(null);
    try {
      await ingresar(email, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <Pantalla>
      <Titulo>Bienvenido a CampoListo</Titulo>
      <Texto tenue>Ingresá con el usuario que te dio el administrador del campo. Para ingresar hace falta conexión; después podés cargar datos sin señal.</Texto>
      <Campo etiqueta="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Campo etiqueta="Contraseña" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={enviar} />
      <MensajeError>{error}</MensajeError>
      <Boton titulo="Ingresar" onPress={enviar} cargando={cargando} deshabilitado={!email || !password} />
      <Texto tenue>Servidor: {API_URL}</Texto>
    </Pantalla>
  );
}

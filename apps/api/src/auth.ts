import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import bcrypt from "bcryptjs";
import { LoginInput, RegistroInput, Rol, type Rol as RolT } from "@campolisto/shared";
import { z } from "zod";
import type { Sql } from "./db.js";
import { HttpError } from "./errores.js";

export interface Usuario {
  sub: string;
  empresa_id: string;
  rol: RolT;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: Usuario;
    user: Usuario;
  }
}

/** Requiere un token válido. */
export async function autenticar(req: FastifyRequest) {
  try {
    await req.jwtVerify();
  } catch {
    throw new HttpError(401, "No autenticado");
  }
}

/** Requiere que el usuario tenga alguno de los roles indicados. */
export function exigirRol(...roles: RolT[]) {
  return async (req: FastifyRequest, _rep: FastifyReply) => {
    await autenticar(req);
    if (!roles.includes(req.user.rol)) throw new HttpError(403, "Tu rol no permite esta acción");
  };
}

/** Roles que pueden modificar datos maestros (campos, lotes, campañas, insumos). */
export const ROLES_GESTION: RolT[] = ["dueno", "encargado"];
/** Roles que cargan datos del campo (labores, lluvias). */
export const ROLES_CARGA: RolT[] = ["dueno", "encargado", "operario"];

const NuevoUsuario = z.object({
  nombre: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(200),
  rol: Rol,
});

export async function rutasAuth(app: FastifyInstance, sql: Sql) {
  const firmar = (u: Usuario) => app.jwt.sign(u, { expiresIn: "30d" });

  app.post("/auth/registro", async (req, rep) => {
    const datos = RegistroInput.parse(req.body);
    const hash = await bcrypt.hash(datos.password, 10);
    const resultado = await sql.begin(async (tx) => {
      const [existe] = await tx`SELECT 1 FROM usuarios WHERE lower(email) = lower(${datos.email})`;
      if (existe) throw new HttpError(409, "Ya existe un usuario con ese email");
      const [empresa] = await tx<{ id: string }[]>`INSERT INTO empresas (nombre) VALUES (${datos.empresa}) RETURNING id`;
      const [usuario] = await tx<{ id: string }[]>`
        INSERT INTO usuarios (empresa_id, email, nombre, password_hash, rol)
        VALUES (${empresa.id}, ${datos.email}, ${datos.nombre}, ${hash}, 'dueno') RETURNING id`;
      return { empresa_id: empresa.id, usuario_id: usuario.id };
    });
    const token = firmar({ sub: resultado.usuario_id, empresa_id: resultado.empresa_id, rol: "dueno" });
    return rep.code(201).send({ token, ...resultado, rol: "dueno" });
  });

  app.post("/auth/login", async (req) => {
    const datos = LoginInput.parse(req.body);
    const [u] = await sql<{ id: string; empresa_id: string; rol: RolT; nombre: string; password_hash: string }[]>`
      SELECT id, empresa_id, rol, nombre, password_hash FROM usuarios WHERE lower(email) = lower(${datos.email})`;
    if (!u || !(await bcrypt.compare(datos.password, u.password_hash))) {
      throw new HttpError(401, "Email o contraseña incorrectos");
    }
    return {
      token: firmar({ sub: u.id, empresa_id: u.empresa_id, rol: u.rol }),
      usuario_id: u.id,
      empresa_id: u.empresa_id,
      nombre: u.nombre,
      rol: u.rol,
    };
  });

  app.get("/auth/yo", { preHandler: autenticar }, async (req) => {
    const [u] = await sql`
      SELECT u.id, u.nombre, u.email, u.rol, e.id AS empresa_id, e.nombre AS empresa
      FROM usuarios u JOIN empresas e ON e.id = u.empresa_id WHERE u.id = ${req.user.sub}`;
    if (!u) throw new HttpError(404, "Usuario no encontrado");
    return u;
  });

  // Alta de usuarios de la misma empresa (encargado, operario, asesor...)
  app.get("/usuarios", { preHandler: exigirRol("dueno") }, async (req) => {
    return sql`SELECT id, nombre, email, rol, creado_en FROM usuarios WHERE empresa_id = ${req.user.empresa_id} ORDER BY nombre`;
  });

  app.post("/usuarios", { preHandler: exigirRol("dueno") }, async (req, rep) => {
    const datos = NuevoUsuario.parse(req.body);
    const [existe] = await sql`SELECT 1 FROM usuarios WHERE lower(email) = lower(${datos.email})`;
    if (existe) throw new HttpError(409, "Ya existe un usuario con ese email");
    const hash = await bcrypt.hash(datos.password, 10);
    const [u] = await sql`
      INSERT INTO usuarios (empresa_id, email, nombre, password_hash, rol)
      VALUES (${req.user.empresa_id}, ${datos.email}, ${datos.nombre}, ${hash}, ${datos.rol})
      RETURNING id, nombre, email, rol`;
    return rep.code(201).send(u);
  });
}

import postgres from "postgres";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
/** Conexión normal o dentro de una transacción. */
export type SqlOTx = Sql | Tx;

export function crearDb(url: string): Sql {
  return postgres(url, {
    max: 10,
    // numeric -> number (las superficies y montos entran cómodos en un double)
    types: {
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => Number(x),
      },
      // date -> "AAAA-MM-DD" (sin convertir a Date, para no correr el día por la zona horaria)
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => x,
      },
    },
    onnotice: () => {},
  });
}

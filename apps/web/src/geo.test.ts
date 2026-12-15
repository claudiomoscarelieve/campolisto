import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PoligonoGeoJSON } from "@campolisto/shared";
import { hectareas, normalizarPoligono, recuadro } from "./geo";

// ~1 km × 1 km cerca de San Francisco (Córdoba). PostGIS da 100,2 ha para este mismo cuadrado.
const CUADRADO = {
  type: "Polygon" as const,
  coordinates: [[[-62.1, -31.4], [-62.08946, -31.4], [-62.08946, -31.40902], [-62.1, -31.40902], [-62.1, -31.4]]] as [number, number][][],
};

describe("geo", () => {
  it("calcula la superficie aproximada en hectáreas", () => {
    const ha = hectareas(CUADRADO);
    assert.ok(Math.abs(ha - 100.2) < 1, `superficie ${ha}`);
  });

  it("descuenta los huecos y suma las partes de un MultiPolygon", () => {
    const conHueco = {
      type: "Polygon" as const,
      coordinates: [CUADRADO.coordinates[0], [[-62.095, -31.403], [-62.094, -31.403], [-62.094, -31.404], [-62.095, -31.404], [-62.095, -31.403]]],
    };
    assert.ok(hectareas(conHueco) < hectareas(CUADRADO));
    const doble = { type: "MultiPolygon" as const, coordinates: [CUADRADO.coordinates, CUADRADO.coordinates] };
    assert.ok(Math.abs(hectareas(doble) - 2 * hectareas(CUADRADO)) < 0.01);
  });

  it("quita la altura y cierra los anillos abiertos", () => {
    const abierto = {
      type: "Polygon" as const,
      coordinates: [[[-62.1, -31.4, 120], [-62.09, -31.4, 121], [-62.09, -31.41, 119], [-62.1, -31.41, 118]]],
    };
    const g = normalizarPoligono(abierto);
    const anillo = g.coordinates[0] as number[][];
    assert.equal(anillo.length, 5);
    assert.deepEqual(anillo[0], anillo[4]);
    assert.ok(anillo.every((p) => p.length === 2));
  });

  it("calcula el recuadro", () => {
    assert.deepEqual(recuadro([CUADRADO as PoligonoGeoJSON]), [-62.1, -31.40902, -62.08946, -31.4]);
  });
});

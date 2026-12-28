import test from "node:test";
import assert from "node:assert/strict";
import {
  drafts,
  filterDrafts,
  concepts,
  letters,
  revision,
  route,
  topics,
} from "../src/studio/model.ts";
import { observations, products } from "../src/research.ts";

test("007A • quatro objetos isolados, rastreáveis e sem oferta", () => {
  assert.equal(drafts.length, 4);
  for (const key of ["id", "sku", "slug"] as const)
    assert.equal(new Set(drafts.map((d) => d[key])).size, 4);
  for (const d of drafts) {
    assert.ok(d.id.startsWith("DEMO-") && d.sku.startsWith("DEMO-"));
    assert.equal(d.publishable, false);
    assert.equal(d.version, revision);
    assert.equal(d.status, "Rascunho");
    assert.equal(d.review, "Pendente");
    for (const ref of d.refs)
      assert.ok(
        products.some((p) => p.id === ref) &&
          observations.some((o) => o.product === ref),
      );
    for (const k of [
      "price",
      "supplier",
      "inventory",
      "rating",
      "discount",
      "shopifyId",
    ])
      assert.ok(!(k in d));
  }
  assert.deepEqual(drafts[3].refs, ["mala", "cabos"]);
  assert.match(drafts[3].note, /não comprovados/);
  assert.equal(new Set(topics).size, 9);
});
test("007A • filtro local combinado, acentos, SKU e vazio", () => {
  assert.equal(filterDrafts(" ORGANIZACAO ", "")[0].slug, "mala");
  assert.deepEqual(filterDrafts("cabos", "Cuidados"), []);
  assert.equal(filterDrafts("demo-obj-02", "")[0].slug, "cabos");
  assert.equal(filterDrafts("", "").length, 4);
  assert.equal(filterDrafts("cabos", "").length, 2);
});
test("007A • links internos preservam área e não aceitam destino arbitrário", () => {
  assert.equal(route("#painel").studio, false);
  assert.equal(route("#estudio/Z/checkout").path, "comparar");
  for (const c of letters)
    for (const d of drafts) {
      assert.equal(route("#estudio/" + c + "/" + d.slug).path, d.slug);
      assert.deepEqual(route("#estudio/" + c + "/fontes/" + d.slug), {
        studio: true,
        concept: c,
        path: "fontes",
        arg: d.slug,
      });
    }
});
test("007A • contraste de texto nas principais superfícies ≥ 4,5:1", () => {
  const lum = (hex: string) =>
    hex
      .slice(1)
      .match(/../g)!
      .reduce((l, h, i) => {
        const s = parseInt(h, 16) / 255;
        return (
          l +
          [0.2126, 0.7152, 0.0722][i] *
            (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
  for (const [fg, bg] of [
    ["#10171f", "#f0fbfa"],
    ["#092e28", "#b8f5df"],
    ["#124cc7", "#ffffff"],
    ...letters.map((c) => [concepts[c].colors[0], concepts[c].colors[2]]),
    ["#302046", "#FFD85A"],
  ])
    assert.ok((lum(bg) + 0.05) / (lum(fg) + 0.05) >= 4.5);
});

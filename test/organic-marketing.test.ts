import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  acquisitionCeiling,
  angles,
  buildUtm,
  customerMessageDraft,
  evaluateDiscount,
  generateOrganicDraft,
  launchCouponProposal,
  marketingBudget,
  marketingKpis,
  organicCalendar,
  organicChannels,
  productKeys,
  readUtm,
  requestPublication,
  type MessageKind,
  type OrganicChannel,
} from "../src/agents/organic-marketing.ts";
import {
  createApprovalQueue,
  createAuditLog,
  findPii,
  verifyAuditLog,
} from "../src/agents/governance.ts";
import {
  defaultApolloFinanceConfig,
  saleEconomics,
} from "../src/apollo-finance.ts";
import { c7LaunchMaps } from "../src/operations/c7-catalog.ts";

const channels = Object.keys(organicChannels) as OrganicChannel[];
const now = Date.parse("2026-12-31T13:00:00.000Z");

test("fase 6 • UTM normaliza nomes e pode ser lida de volta", () => {
  const link = buildUtm({
    path: "/products/linha-pesca-multifilamento-dyneema-015mm-100-metros",
    channel: "instagram",
    campaign: "Lançamento Orgânico",
    content: "Dia 01 / Caixas",
  });
  const u = new URL(link);
  assert.equal(u.origin, "https://ap0ph9-tw.myshopify.com");
  assert.equal(u.searchParams.get("utm_campaign"), "lancamento_organico");
  assert.equal(u.searchParams.get("utm_medium"), "organic_social");
  assert.deepEqual(readUtm(link), {
    source: "instagram",
    medium: "organic_social",
    campaign: "lancamento_organico",
    content: "dia_01_caixas",
  });
});

test("fase 6 • UTM recusa canal pago, endereço externo e dado pessoal", () => {
  const base = {
    channel: "tiktok" as const,
    campaign: "lancamento",
    content: "video",
  };
  for (const channel of ["google_ads", "paid", "__proto__", ""])
    assert.throws(() =>
      buildUtm({ ...base, channel: channel as OrganicChannel }),
    );
  for (const path of [
    "https://evil.example/",
    "//evil.example",
    "/checkout",
    "/products/../admin",
    "/?utm_source=x",
    "/pages/contato#x",
  ])
    assert.throws(() => buildUtm({ ...base, path }), path);
  for (const content of [
    "cliente@example.com",
    "529.982.247-25",
    "12345678901",
    "29600-000",
    "token",
    "",
    "a".repeat(81),
  ])
    assert.throws(() => buildUtm({ ...base, content }), content);
  const good = buildUtm(base);
  assert.equal(readUtm(good + "&utm_source=instagram"), null);
  assert.equal(readUtm(good.replace("organic_social", "cpc")), null);
  assert.equal(readUtm("não é url"), null);
});

test("fase 6 • ORION gera rascunhos orgânicos para os três produtos", () => {
  for (const product of productKeys)
    for (const angle of angles)
      for (const channel of channels) {
        const d = generateOrganicDraft({ product, angle, channel });
        assert.equal(d.actor, "ORION");
        assert.equal(d.channel, "organico");
        assert.equal(d.budgetCents, 0);
        assert.equal(d.published, false);
        assert.equal(d.needsOwnerApproval, true);
        assert.equal(d.imageBrief.imageGenerated, false);
        assert.equal(d.videoScript.videoGenerated, false);
        assert.equal(d.videoScript.storyboard.length, 4);
        assert.deepEqual(findPii(d.text), []);
        assert.equal(readUtm(d.link)?.source, channel);
        assert.match(d.text, /mais frete/);
        assert.doesNotMatch(d.text, /frete grátis|últimas unidades|só hoje/i);
      }
  const lamp = generateOrganicDraft({
    product: "luminaria",
    angle: "detalhes",
    channel: "instagram",
  });
  assert.match(lamp.text, /R\$ 49,90/);
  assert.match(lamp.text, /não é recarregável/i);
});

test("fase 6 • gerador respeita papel, pausa e catálogo", () => {
  const base = {
    product: "caixas" as const,
    angle: "apresentacao" as const,
    channel: "instagram" as const,
  };
  assert.throws(() => generateOrganicDraft({ ...base, actor: "TITAN" }));
  assert.throws(() => generateOrganicDraft({ ...base, paused: true }));
  assert.throws(() => generateOrganicDraft({ ...base, day: 31 }));
  assert.throws(() =>
    generateOrganicDraft({
      ...base,
      product: "camiseta" as unknown as "caixas",
    }),
  );
  assert.equal(generateOrganicDraft(base).id, generateOrganicDraft(base).id);
});

test("fase 6 • publicação só entra na fila do titular e fica auditada", () => {
  const queue = createApprovalQueue();
  const audit = createAuditLog();
  const d = generateOrganicDraft({
    product: "linha",
    angle: "apresentacao",
    channel: "tiktok",
  });
  const a = requestPublication(d, queue, audit, now);
  const b = requestPublication(d, queue, audit, now + 1);
  assert.equal(a.queued, true);
  assert.equal(b.queued && b.duplicate, true);
  assert.equal(queue.list(now).length, 1);
  const changed = requestPublication(
    { ...d, text: d.text + " Texto alterado." },
    queue,
    audit,
    now + 2,
  );
  assert.equal(changed.queued, true);
  assert.equal(queue.list(now).length, 2);
  const item = queue.list(now)[0];
  assert.equal(queue.decide(item.id, "ORION", true, now + 3).ok, false);
  const ok = queue.decide(item.id, "titular", true, now + 3);
  assert.equal(ok.ok, true);
  assert.ok(queue.list(now).every((q) => q.executed === false));
  assert.equal(
    requestPublication(d, queue, audit, now + 4, true).queued,
    false,
  );
  assert.equal(audit.list().length, 4);
  assert.ok(verifyAuditLog(audit.list()));
});

test("fase 6 • calendário de 30 dias cobre produtos e ângulos", () => {
  const cal = organicCalendar();
  assert.equal(cal.length, 13);
  assert.deepEqual(
    cal.map((c) => c.day),
    [1, 3, 5, 8, 10, 12, 15, 17, 19, 22, 24, 26, 29],
  );
  for (const p of productKeys)
    for (const a of angles)
      assert.ok(cal.some((c) => c.product === p && c.angle === a));
  const links = cal.flatMap((c) => Object.values(c.links));
  assert.equal(new Set(links).size, links.length);
  assert.equal(links.length, 39);
  assert.throws(() => organicCalendar({ paused: true }));
});

test("fase 6 • margem mantém NF de 4% e reproduz a fase 2", () => {
  const expected = { caixas: 1976, linha: 2222, luminaria: 1058 };
  for (const [i, p] of productKeys.entries()) {
    const r = evaluateDiscount(p, { type: "fixed", cents: 0 });
    assert.equal(r.worstProfitCents, expected[p]);
    const original = saleEconomics(
      c7LaunchMaps[i],
      "card",
      "sul_sudeste_centro_oeste",
    );
    for (const row of r.rows) {
      assert.equal(row.nfCents, original.nfCents);
      assert.ok(row.nfCents > 0);
    }
  }
});

test("fase 6 • cupom proposto preserva margem nos planos Advanced e Basic", () => {
  const c = launchCouponProposal();
  assert.equal(c.acceptable, true);
  assert.equal(c.createdInShopify, false);
  assert.deepEqual(c.excluded, ["luminaria"]);
  assert.equal(c.plans.length, 2);
  for (const p of c.plans)
    for (const i of p.items)
      assert.ok(i.rows.every((r) => r.marginBps >= 1000));
  assert.equal(
    launchCouponProposal(undefined, ["caixas", "linha", "luminaria"])
      .acceptable,
    false,
  );
  assert.equal(
    evaluateDiscount("luminaria", { type: "percent", bps: 1000 }).acceptable,
    false,
  );
  for (const discount of [
    { type: "percent", bps: -1 },
    { type: "percent", bps: 10000 },
    { type: "percent", bps: 1.5 },
    { type: "fixed", cents: 6599 },
    { type: "fixed", cents: Number.NaN },
  ] as const)
    assert.throws(() => evaluateDiscount("caixas", discount));
});

test("fase 6 • teto de aquisição por produto não libera anúncios", () => {
  const expected = { caixas: 900, linha: 1100, luminaria: 200 };
  for (const p of productKeys) {
    for (const shopifyPlan of ["advanced", "basic"] as const) {
      const c = acquisitionCeiling(p, {
        ...defaultApolloFinanceConfig,
        shopifyPlan,
      });
      assert.equal(c.authorizedAdsCents, 0);
      for (const r of c.rows)
        assert.ok(r.profitCents - c.recommendedCents >= r.retainedCents);
      assert.ok(c.recommendedCents <= c.breakEvenCents);
      if (shopifyPlan === "advanced")
        assert.equal(c.recommendedCents, expected[p]);
    }
  }
  assert.equal(marketingBudget.adsCents, 0);
  assert.equal(
    marketingBudget.reserveCents +
      marketingBudget.returnsCents +
      marketingBudget.adsCents,
    marketingBudget.totalCents,
  );
});

test("fase 6 • métricas vazias ficam sem valor e gasto gera alerta", () => {
  const zero = {
    channel: "instagram" as const,
    impressions: 0,
    clicks: 0,
    sessions: 0,
    addToCart: 0,
    orders: 0,
    newCustomers: 0,
    revenueCents: 0,
    contributionCents: 0,
    spendCents: 0,
    refundedOrders: 0,
  };
  const empty = marketingKpis(zero);
  assert.equal(empty.conversion, null);
  assert.equal(empty.cacCents, null);
  const k = marketingKpis({
    ...zero,
    impressions: 1000,
    clicks: 50,
    sessions: 40,
    addToCart: 4,
    orders: 2,
    newCustomers: 2,
    revenueCents: 12000,
    contributionCents: 4000,
  });
  assert.equal(k.ctr, 0.05);
  assert.equal(k.conversion, 0.05);
  assert.equal(k.averageOrderCents, 6000);
  assert.equal(k.cacCents, 0);
  assert.deepEqual(k.alerts, []);
  assert.deepEqual(marketingKpis({ ...zero, spendCents: 100 }).alerts, [
    "GASTO_NAO_AUTORIZADO",
  ]);
  assert.throws(() => marketingKpis({ ...zero, clicks: -1 }));
  assert.throws(() => marketingKpis({ ...zero, refundedOrders: 1 }));
});

test("fase 6 • mensagens de marketing exigem consentimento e não são enviadas", () => {
  const kinds: MessageKind[] = [
    "boas_vindas",
    "lancamento",
    "carrinho",
    "pedido_confirmado",
    "pedido_enviado",
    "pos_entrega",
  ];
  for (const channel of ["email", "whatsapp"] as const)
    for (const kind of kinds) {
      if (["boas_vindas", "lancamento", "carrinho"].includes(kind)) {
        assert.throws(() => customerMessageDraft({ kind, channel }));
        const m = customerMessageDraft({ kind, channel, consent: true });
        assert.match(m.text, channel === "email" ? /descadastro/ : /SAIR/);
      }
      const m = customerMessageDraft({ kind, channel, consent: true });
      assert.equal(m.sent, false);
      assert.equal(m.needsOwnerApproval, true);
      assert.deepEqual(findPii(m.text), []);
    }
});

test("fase 6 • módulo não faz chamadas externas", () => {
  const src = readFileSync(
    new URL("../src/agents/organic-marketing.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|WebSocket|setInterval/);
});

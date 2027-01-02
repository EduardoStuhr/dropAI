import { Desk } from "./desk/Desk";
import { Readiness } from "./readiness/Readiness";
import { Operations } from "./operations/Operations";
import { ProductionOps } from "./operations/ProductionOps";
import { Editor } from "./editorial/Editor";
import { Atelier } from "./atelier/Atelier";
import { Validation } from "./validation/Validation";
import { SourcePanel } from "./sources/Panel";
import { Hub } from "./Hub";
import React, { useState as use, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ListChecks,
  CalendarDays,
  LayoutDashboard,
  Bot,
  Globe2,
  ScanLine,
  Store,
  Truck,
  ShoppingBag,
  Package,
  Boxes,
  ChartNoAxesCombined,
  Calculator,
  Workflow,
  CheckCheck,
  FileChartColumn,
  History,
  Settings2,
  Menu,
  LogOut,
  Play,
  ArrowUpRight,
  X,
  Pause,
  Layers3,
  Search,
  Orbit,
  Compass,
  Hexagon,
  ShieldCheck,
  Download,
  RefreshCw,
  LockKeyhole,
  ChevronRight,
} from "lucide-react";
import type { Row } from "./core";
import "./style.css";
import { calculate, keys, unit, readValue, labels } from "./economics";
import { officialPage } from "./production-view";
import {
  readMoney,
  readRate,
  regimeLabels,
  regimes,
  unitEconomics,
  type Regime,
} from "./unit-economics";
import { ApolloFinancePanel } from "./ApolloFinancePanel";
const pages = [
  "Visão geral",
  "Central de agentes",
  "Inteligência de mercado",
  "Radar de produtos",
  "Concorrentes",
  "Fornecedores",
  "Catálogo Shopify",
  "Locais",
  "Estoque",
  "Financeiro",
  "Calculadora",
  "Automações",
  "Aprovações",
  "Relatórios",
  "Logs e auditoria",
  "Configurações",
  "Pedidos",
  "Validação comercial",
  "Estúdio privado",
  "Marketing privado",
  "Operações",
  "Prontidão",
  "Mesa e tech",
];
const icons = [
  LayoutDashboard,
  Bot,
  Globe2,
  ScanLine,
  Store,
  Truck,
  ShoppingBag,
  Package,
  Boxes,
  ChartNoAxesCombined,
  Calculator,
  Workflow,
  CheckCheck,
  FileChartColumn,
  History,
  Settings2,
  ShoppingBag,
  ShieldCheck,
  Layers3,
  CalendarDays,
  ListChecks,
  FileChartColumn,
  Store,
];
const money = (x: number) =>
  x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (x: number) => (x * 100).toFixed(1).replace(".", ",") + "%";
const format = (v: any, k = ""): string =>
  v == null
    ? "N/D"
    : typeof v === "number"
      ? k.includes("R$")
        ? money(v)
        : k.includes("%")
          ? pct(v)
          : v.toLocaleString("pt-BR")
      : typeof v === "object"
        ? JSON.stringify(v)
        : String(v);
async function api(path: string, body?: any) {
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          ...(path === "control" && body.key === "level"
            ? { redirect: "error" as const }
            : {}),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (r.status === 401 && path !== "login") throw Error("401");
  const j: any = await r.json().catch(() => {
    throw Error(
      "Sessão ou resposta inválida. Atualize o painel antes de tentar novamente.",
    );
  });
  if (
    !r.ok &&
    path === "procedures" &&
    ["guboRead", "readOrders"].includes(body?.op)
  )
    throw Error(typeof j?.stage === "string" ? j.stage : "");
  if (!r.ok) throw Error(j.error || "Erro de conexão");
  return j;
}
function Brand() {
  return (
    <div className="brand">
      <span>
        <Layers3 size={23} />
      </span>
      drop<b>AI</b>
    </div>
  );
}
function Grid({
  rows,
  open,
  label,
}: {
  rows: Row[];
  open: (a: Row) => void;
  label: string;
}) {
  const [q, Q] = use(""),
    [i, I] = use(0),
    [sort, S] = use(""),
    [asc, A] = use(true);
  const visible = rows.filter((r) =>
    JSON.stringify(r).toLowerCase().includes(q.toLowerCase()),
  );
  if (sort)
    visible.sort(
      (a, b) =>
        String(a[sort]).localeCompare(String(b[sort]), "pt-BR", {
          numeric: true,
        }) * (asc ? 1 : -1),
    );
  const keys = Object.keys(rows[0] || {});
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(visible, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = label + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 500);
  };
  return (
    <section>
      <div className="line">
        <div className="search">
          <Search size={16} />
          <input
            placeholder="Filtrar registros"
            value={q}
            onChange={(e) => {
              Q(e.target.value);
              I(0);
            }}
          />
        </div>
        <button onClick={download}>
          <Download size={15} /> JSON
        </button>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {keys.map((k) => (
                <th key={k}>
                  <button
                    onClick={() => {
                      S(k);
                      A(sort !== k || !asc);
                      I(0);
                    }}
                  >
                    {k} {k === sort ? (asc ? "↑" : "↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.slice(i, i + 15).map((r, j) => (
              <tr key={j} onClick={() => open(r)}>
                {keys.map((k, m) => (
                  <td key={k} className={r[k] < 0 ? "neg" : ""}>
                    {m === 0 ? (
                      <button onClick={() => open(r)}>{format(r[k], k)}</button>
                    ) : (
                      format(r[k], k)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="line">
        <small>
          {visible.length ? i + 1 : 0}–{Math.min(visible.length, i + 15)} de{" "}
          {visible.length} • selecione uma linha para detalhes
        </small>
        <div className="row">
          <button disabled={!i} onClick={() => I(i - 15)}>
            Anterior
          </button>
          <button disabled={visible.length <= i + 15} onClick={() => I(i + 15)}>
            Próxima
          </button>
        </div>
      </div>
    </section>
  );
}
function ShopPage({ page, shop, open, fail }: Row) {
  const options: Record<number, string[]> = {
    6: ["products", "variants"],
    7: ["locations"],
    8: shop.policy?.locations ? ["levels", "variants"] : ["variants"],
  };
  const labels: Record<string, string> = {
    products: "Produtos",
    variants: "Variantes e saldo agregado",
    locations: "Locais",
    levels: "Estoque por local",
  };
  const [kind, K] = use(options[page][0]),
    [offset, D] = use(0),
    [data, S] = use<Row>();
  const [failed, F] = use(false);
  const unavailable = page === 7 && !shop.policy?.locations;
  useEffect(() => {
    let live = true;
    if (!unavailable) {
      S(undefined);
      F(false);
      api(
        "shop?kind=" +
          kind +
          "&offset=" +
          offset +
          "&run=" +
          encodeURIComponent(shop.run),
      )
        .then((x) => {
          if (live) S(x);
        })
        .catch((e) => {
          if (live) {
            fail(e);
            F(true);
          }
        });
    }
    return () => {
      live = false;
    };
  }, [offset, kind, shop.run]);
  return (
    <>
      <section>
        <div className="row">
          {options[page].map((x) => (
            <button
              key={x}
              className={x === kind ? "active" : ""}
              onClick={() => {
                D(0);
                K(x);
              }}
            >
              {labels[x]}
            </button>
          ))}
        </div>
        {!shop.policy?.locations && (
          <p>
            Locais e quantidades por local indisponíveis sem read_locations.
          </p>
        )}
        <p>
          Marca ou vendedor não comprova homologação. Quantidade ausente não
          representa saldo zero.
        </p>
        {!unavailable && (
          <div className="row">
            <button disabled={!offset} onClick={() => D(offset - 50)}>
              Lote anterior
            </button>
            <small>Lote {offset / 50 + 1}</small>
            <button disabled={!data?.more} onClick={() => D(offset + 50)}>
              Próximo lote
            </button>
          </div>
        )}
      </section>
      {!unavailable &&
        (failed ? (
          <p role="alert">Página indisponível. Atualize o painel.</p>
        ) : data ? (
          <Grid
            key={kind + offset}
            rows={data.items}
            label={labels[kind]}
            open={open}
          />
        ) : (
          <p>Carregando retrato…</p>
        ))}
    </>
  );
}

const stamp = (ms: number) =>
  ms
    ? new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
      " BRT"
    : "N/D";
function CalculatorPanel({ official }: { official: boolean }) {
  const [values, set] = use<Record<string, string>>({});
  const volume = /^\d+$/.test(values.volume || "")
    ? Number(values.volume)
    : NaN;
  const inputs = Object.fromEntries(
    keys.map((k) => [k, readValue(k, values[k] || "")]),
  );
  const result =
    Number.isInteger(volume) && volume > 0 && volume <= 1000
      ? calculate(inputs, volume).result
      : null;
  const field = (k: string, label: string) => (
    <label key={k}>
      {label}
      <input
        inputMode="decimal"
        maxLength={12}
        value={values[k] ?? ""}
        onChange={(e) => set({ ...values, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <>
      <section>
        <div className="line">
          <h2>Projeção manual · BRL</h2>
          <button onClick={() => set({})}>Limpar campos</button>
        </div>
        <p>
          Informe todos os valores, inclusive zeros explícitos. Valores por
          pedido, exceto aporte e fixos. Um novo cliente por pedido. Nada é
          gravado ou enviado aos agentes.
        </p>
        <div className="fields">
          {field("volume", "Pedidos projetados por mês (1–1000)")}
          {keys.map((k) => field(k, labels[k] + " (" + unit(k) + ")"))}
        </div>
      </section>
      <section aria-live="polite">
        <h2>Resultado projetado</h2>
        {result ? (
          <dl>
            {Object.entries({
              "Receita efetiva mensal": result.effective,
              "Custo entregue por pedido": result.delivered,
              CAC: result.cac,
              "CAC máximo": result.maxCac,
              "Contribuição mensal": result.monthlyContribution,
              Operacional: result.operating,
              "Líquido projetado": result.net,
              "Capital de giro": result.working,
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v === null ? "N/D" : money(v / 100)}</dd>
              </div>
            ))}
            <div>
              <dt>Ponto de equilíbrio</dt>
              <dd>{result.breakEven ?? "N/D"}</dd>
            </div>
            <div>
              <dt>ROAS</dt>
              <dd>{result.roas100 === null ? "N/D" : result.roas100 / 100}</dd>
            </div>
          </dl>
        ) : (
          <p>
            N/D · Preencha todos os campos válidos. Use até duas casas decimais,
            percentuais de 0 a 100 e dias inteiros.
          </p>
        )}
      </section>
      <UnitSkuPanel />
      <ApolloFinancePanel official={official} />
    </>
  );
}
function UnitSkuPanel() {
  const [values, set] = use<Record<string, string>>({ taxRegime: "unset" });
  const moneyField = (k: string) => readMoney(values[k] || "");
  const rateField = (k: string) => readRate(values[k] || "");
  const sale = (values.salePriceCents || "").trim();
  const computed = unitEconomics({
    sku: (values.sku || "").trim(),
    acquisitionCents: moneyField("acquisitionCents"),
    freightCents: moneyField("freightCents"),
    packCents: moneyField("packCents"),
    shopifyBps: rateField("shopifyBps"),
    gatewayBps: rateField("gatewayBps"),
    gatewayFixedCents: moneyField("gatewayFixedCents"),
    taxRegime: regimes.includes(values.taxRegime as Regime)
      ? (values.taxRegime as Regime)
      : null,
    taxBps: rateField("taxBps"),
    cacCents: moneyField("cacCents"),
    returnReserveBps: rateField("returnReserveBps"),
    targetMarginBps: rateField("targetMarginBps"),
    salePriceCents: sale ? moneyField("salePriceCents") : null,
  });
  const result = computed.result;
  const field = (k: string, label: string) => (
    <label key={k}>
      {label}
      <input
        inputMode="decimal"
        maxLength={16}
        value={values[k] ?? ""}
        onChange={(e) => set({ ...values, [k]: e.target.value })}
      />
    </label>
  );
  const money = (cents: number | null) =>
    cents === null
      ? "N/D"
      : (cents / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        });
  return (
    <>
      <section>
        <div className="line">
          <h2>Custo e margem por SKU · somente leitura</h2>
          <button onClick={() => set({ taxRegime: "unset" })}>Limpar SKU</button>
        </div>
        <p>
          APOLLO calcula em centavos. Informe todos os insumos, inclusive zeros.
          Regime fiscal não define alíquota. Taxas de gateway, Shopify, CAC e
          preço de venda dependem de confirmação do titular. Nada é gravado,
          enviado ou tratado como cotação vigente.
        </p>
        <div className="fields">
          {field("sku", "SKU")}
          {field("acquisitionCents", "Custo do produto (R$)")}
          {field("freightCents", "Frete do fornecedor (R$)")}
          {field("packCents", "Embalagem (R$)")}
          {field("shopifyBps", "Shopify (%)")}
          {field("gatewayBps", "Gateway (%)")}
          {field("gatewayFixedCents", "Gateway fixo (R$)")}
          <label>
            Regime fiscal
            <select
              value={values.taxRegime || "unset"}
              onChange={(e) => set({ ...values, taxRegime: e.target.value })}
            >
              {regimes.map((r) => (
                <option key={r} value={r}>
                  {regimeLabels[r]}
                </option>
              ))}
            </select>
          </label>
          {field("taxBps", "Tributo placeholder (%)")}
          {field("cacCents", "CAC (R$)")}
          {field("returnReserveBps", "Reserva de devolução (%)")}
          {field("targetMarginBps", "Margem alvo (%)")}
          {field("salePriceCents", "Preço informado (R$, opcional)")}
        </div>
      </section>
      <section aria-live="polite">
        <h2>Resultado por SKU</h2>
        {result ? (
          <dl>
            {(
              [
                ["SKU", result.sku],
                ["Custo entregue", money(result.landedCents)],
                ["Taxas", money(result.feesCents)],
                ["Tributo placeholder", money(result.taxCents)],
                ["Reserva de devolução", money(result.reserveCents)],
                ["Custo total", money(result.totalCostCents)],
                ["Preço proposto", money(result.proposedPriceCents)],
                ["Preço usado", money(result.salePriceCents)],
                [
                  "Margem",
                  result.marginBps === null
                    ? "N/D"
                    : (result.marginBps / 100).toFixed(2).replace(".", ",") +
                      "%",
                ],
                ["Decisão técnica", result.decision],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            N/D · Preencha SKU e todos os insumos. Sem alíquota, tarifa ou preço
            presumidos.
          </p>
        )}
      </section>
    </>
  );
}
function Snapshot({ shop }: Row) {
  return (
    <>
      <div className="stats">
        {Object.entries({
          Produtos: "products",
          Variantes: "variants",
          "Níveis de estoque": "levels",
          Locais: "locations",
        }).map(([label, k]) => (
          <section key={k} className="kpi">
            <small>{label}</small>
            <strong>{shop?.totals?.[k] ?? "N/D"}</strong>
            <small>
              {shop?.run
                ? shop.totals?.[k] == null
                  ? "Não integrado"
                  : "Registros no retrato"
                : "Sem retrato"}
            </small>
          </section>
        ))}
      </div>
      <small>
        Shopify Admin ·{" "}
        {shop?.run
          ? "Retrato " + shop.origin + " em " + stamp(shop.at)
          : "Nenhum retrato completo validado"}
        . O número de níveis não indica unidades disponíveis.
      </small>
    </>
  );
}
function ShopRead({ state, busy, action }: Row) {
  const sync = state.sync,
    last = state.shop?.last;
  return (
    <section className="shop-status">
      <div className="line">
        <h2>Sincronização manual</h2>
        <button
          className="primary"
          disabled={busy || !sync?.allowed}
          onClick={() => {
            if (
              confirm(
                "Confirmar apenas um lote de catálogo, variantes, locais autorizados e estoque?",
              )
            )
              action("run", {
                actor: "Shopify",
                run: sync.next?.run || crypto.randomUUID(),
                page: sync.next?.page ?? 0,
              });
          }}
        >
          <RefreshCw size={15} />
          {sync?.expiredBatch
            ? "Encerrar lote expirado"
            : sync?.next
              ? "Continuar lote"
              : "Iniciar leitura"}
        </button>
      </div>
      <p>
        Somente leitura · uma página por confirmação. Esta tela não testa as
        credenciais atuais.
      </p>
      {last && (
        <p>
          Último lote ·{" "}
          {last.state === "complete"
            ? "concluído"
            : last.state === "failed"
              ? "falhou"
              : "em preparação"}{" "}
          · {last.pages} páginas · {last.points || "N/D"} pontos GraphQL
        </p>
      )}
      {sync?.scopeIssue && (
        <p className="neg">
          Escopos insuficientes ou excessivos no último lote. Revise o acesso
          antes de nova leitura.
        </p>
      )}
      {sync?.lastError && (
        <p className="neg">
          Última falha · {sync.lastError}.{" "}
          {state.shop?.run
            ? "O retrato anterior foi preservado."
            : "Ainda não há retrato validado."}
        </p>
      )}
      {sync?.resumeAt > Date.now() && (
        <p>Aguarde até {stamp(sync.resumeAt)} e atualize o painel.</p>
      )}
      {sync?.expiredBatch && (
        <p>
          Lote expirado. Encerre o lote antes de autorizar uma nova leitura.
        </p>
      )}
      <div role="status">
        {sync?.messages.map((x: string) => (
          <p key={x} className="ac-amber">
            {x}
          </p>
        ))}
        {busy && <p>Solicitação em andamento…</p>}
      </div>
      <small>
        Sem repetição automática. Após resolver os bloqueios com autorização do
        titular, atualize o painel e confira a próxima etapa.
      </small>
    </section>
  );
}
const unavailable: Record<number, string> = {
  4: "Sem concorrentes com fonte e data aprovadas.",
  9: "Receita, pedidos, margem e lucro N/D. Fontes financeiras não integradas.",
  12: "Decisões comerciais anteriores estão isoladas. Revise propostas e execuções individualmente na Central de agentes.",
  16: "Pedidos não integrados. A permissão read_orders não faz parte do aplicativo. Quantidade e faturamento N/D.",
};
function OfficialLevel({
  current,
  maximum,
  disabled,
  save,
  clear,
}: {
  current: number;
  maximum: number;
  disabled: boolean;
  save: (level: number) => Promise<void>;
  clear: () => void;
}) {
  const [draft, choose] = use(current);
  const selector = React.useRef<HTMLSelectElement>(null);
  const sending = React.useRef(false);
  const levels = [1, 2].filter((n) => n <= maximum);
  const locked = disabled || !levels.includes(current);
  async function submit() {
    const requested = draft;
    if (
      locked ||
      sending.current ||
      requested === current ||
      !levels.includes(requested)
    )
      return;
    sending.current = true;
    choose(current);
    try {
      await save(requested);
    } finally {
      sending.current = false;
    }
  }
  return (
    <>
      <label>
        Nível de autonomia
        <select
          ref={selector}
          disabled={locked}
          value={draft}
          onChange={(event) => {
            const value = Number(event.currentTarget.value);
            if (!locked && levels.includes(value)) {
              clear();
              choose(value);
            }
          }}
        >
          {levels.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {draft !== current && (
        <div role="group" aria-labelledby="level-change">
          <p id="level-change" aria-live="polite">
            Alterar do nível {current} para o nível {draft}? A pausa e a agenda
            permanecem como estão.
          </p>
          <div className="row">
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                choose(current);
                selector.current?.focus();
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="primary"
              disabled={locked}
              onClick={submit}
            >
              Confirmar alteração
            </button>
          </div>
        </div>
      )}
    </>
  );
}
function App() {
  const [hub, showHub] = use(() => location.hash === "#agentes");
  useEffect(() => {
    const update = () => showHub(location.hash === "#agentes");
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const [state, set] = use<Row | null>(),
    [page, P] = use(0),
    [menu, M] = use(false),
    [busy, B] = use(false),
    [error, E] = use(""),
    [note, N] = use(""),
    [modal, O] = use<Row | null>(null);
  const fail = (e: Error) => {
    if (e.message === "401") {
      set(null);
      O(null);
      E(state ? "Sessão encerrada. Entre novamente." : "");
    } else E(e.message);
  };
  const refresh = async () => {
    const s = await api("state");
    set(s);
    E("");
    return s;
  };
  useEffect(() => {
    refresh().catch(fail);
  }, []);
  function nav(i: number) {
    P(state?.official ? officialPage(i) : i);
    M(false);
    O(null);
    E("");
    N("");
    window.scrollTo(0, 0);
  }
  async function action(path: string, body: Row = {}) {
    const changingLevel =
      state?.official && path === "control" && body.key === "level";
    B(true);
    E("");
    N(changingLevel ? "Verificando a alteração de nível…" : "");
    try {
      const result = await api(path, body);
      if (path === "logout") {
        set(null);
        location.hash = "painel";
        nav(0);
        return;
      }

      const updated = await refresh();
      if (changingLevel) {
        if (
          result?.ok !== true ||
          updated.official !== true ||
          updated.role !== "Admin" ||
          !Number.isInteger(updated.level) ||
          body.value > updated.level ||
          updated.control?.invalidControl ||
          updated.control?.level !== body.value
        ) {
          N("");
          E(
            "Alteração de nível não confirmada. Confira o nível retornado pelo servidor antes de prosseguir.",
          );
          return;
        }
        N(`Nível ${body.value} confirmado pelo servidor.`);
        return;
      }
      N(
        body.actor === "Shopify"
          ? result.replayed
            ? "Lote já recebido"
            : result.complete
              ? "Retrato completo validado e salvo"
              : "Lote salvo. Continue a leitura."
          : path === "run"
            ? "Execução concluída"
            : "Alteração confirmada",
      );
    } catch (e) {
      if (changingLevel) N("");
      if (state) await refresh().catch(fail);
      fail(e as Error);
    } finally {
      B(false);
    }
  }
  const ctrl = (key: string, value: any) => action("control", { key, value });
  if (state === null)
    return (
      <main className="login">
        <section>
          <Brand />
          <h1>Acesso restrito</h1>
          <p>Entre na central de operações.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              action("login", {
                password: new FormData(e.currentTarget).get("password"),
              });
            }}
          >
            <input
              type="password"
              required
              autoComplete="current-password"
              name="password"
              placeholder="Senha de acesso"
              aria-label="Senha de acesso"
            />
            <button className="primary" disabled={busy}>
              <LockKeyhole size={15} />
              Entrar
            </button>
          </form>
          {error && <p className="neg">{error}</p>}
        </section>
      </main>
    );
  if (state && hub)
    return (
      <main className="ac-shell">
        <div>
          <div>
            <small className="ac-kicker">DROPai / OPERAÇÕES</small>
            <h1>Central de agentes</h1>
          </div>
          <a href="#painel">Voltar ao painel</a>
        </div>
        {error && <p role="alert">{error}</p>}
        <Hub
          api={api}
          refresh={refresh}
          read={state.role !== "Admin"}
          control={state.control}
          fail={fail}
          nav={(i: number) => {
            location.hash = "painel";
            nav(i);
          }}
        />
      </main>
    );

  if (!state)
    return (
      <main className="login">
        <section>
          <Brand />
          <p>{error || "Consultando o painel…"}</p>
          {error && (
            <button onClick={() => refresh().catch(fail)}>Atualizar</button>
          )}
        </section>
      </main>
    );
  const { role, control, shop } = state,
    read = role !== "Admin";
  const shown = state.official ? officialPage(page) : page;
  const stop = (
    <button
      className={control.paused ? "primary" : "stop"}
      disabled={read || busy}
      onClick={() => {
        if (!control.paused || confirm("Retomar as operações autorizadas?"))
          ctrl("paused", !control.paused);
      }}
    >
      {control.paused ? <Play size={14} /> : <Pause size={14} />}
      {control.paused ? "Retomar" : "Interromper"}
    </button>
  );
  const current = pages[shown];
  return (
    <>
      <aside className={menu ? "shown" : ""}>
        <Brand />
        <nav>
          {[
            0, 1, 21, 22, 2, 3, 4, 5, 17, 6, 7, 8, 16, 20, 18, 19, 9, 10, 11,
            12, 13, 14, 15,
          ]
            .filter((i) => !state.official || officialPage(i) === i)
            .map((i) => {
              const a = pages[i];
              const Icon = icons[i];
              return (
                <React.Fragment key={a}>
                  {[0, 2, 6, 9, 11].includes(i) && (
                    <small>
                      {
                        (
                          {
                            0: "Central",
                            2: "Pesquisa",
                            6: "Loja",
                            9: "Resultados",
                            11: "Controle",
                          } as Row
                        )[i]
                      }
                    </small>
                  )}
                  <button
                    className={shown === i ? "active" : ""}
                    onClick={() => {
                      if (i === 1) {
                        M(false);
                        location.hash = "agentes";
                      } else nav(i);
                    }}
                  >
                    <Icon size={16} />
                    {a}
                  </button>
                </React.Fragment>
              );
            })}
        </nav>
        <button onClick={() => action("logout")}>
          <LogOut size={16} />
          Sair • {role}
        </button>
      </aside>
      {menu && <div className="veil" onClick={() => M(false)} />}
      <main className="panel">
        <header>
          <button className="menu" onClick={() => M(true)} aria-label="Menu">
            <Menu size={19} />
          </button>
          <div className="row">
            <ShieldCheck size={16} color="#4ed3b3" />
            Nível {control.level}
            <span className="hide">
              • {control.scheduled ? "Agenda diária" : "Execução manual"}
            </span>
          </div>
          <div className="row">
            <button
              aria-label="Atualizar"
              disabled={state.official && busy}
              onClick={() => {
                if (!state.official) return void refresh().catch(fail);
                B(true);
                N("");
                refresh()
                  .catch(fail)
                  .finally(() => B(false));
              }}
            >
              <RefreshCw size={15} />
            </button>
            {stop}
          </div>
        </header>
        <article>
          <div className="line">
            <div>
              <h1>{current}</h1>
              <small>Operação · somente dados verificados</small>
            </div>
            <button onClick={() => (location.hash = "agentes")}>
              Central de agentes <ArrowUpRight size={14} />
            </button>
          </div>
          {error && (
            <p className="neg" role="alert">
              {error}
            </p>
          )}
          {note && <p role="status">{note}</p>}
          {!state.official && [0, 6, 7, 8, 13].includes(shown) && (
            <Snapshot shop={shop} />
          )}
          {shown === 0 && (
            <>
              <div className="cards">
                <section>
                  <h2>Operações</h2>
                  <p>
                    {control.paused
                      ? "Pausa global ativa"
                      : "Operação liberada conforme permissões"}{" "}
                    ·{" "}
                    {control.scheduled
                      ? "Agenda configurada"
                      : "Agenda desligada"}
                  </p>
                  {state.official ? (
                    <p>
                      Pesquisa privada oficial. Comércio, agenda e publicação
                      bloqueados.
                    </p>
                  ) : (
                    <button onClick={() => nav(6)}>
                      Ver catálogo <ChevronRight size={14} />
                    </button>
                  )}
                </section>
                <section>
                  <h2>Resultados comerciais</h2>
                  <p>
                    {state.official
                      ? (state.commercial?.reason ??
                        "Pedidos não integrados · receita e margem N/D.")
                      : "Pedidos não integrados · receita e margem N/D."}
                  </p>
                  <button onClick={() => nav(10)}>Abrir calculadora</button>
                </section>
              </div>
              <section>
                <h2>Fontes e histórico</h2>
                <p>
                  O painel usa retratos validados. Estudos e execuções
                  anteriores com evidência não verificada permanecem isolados.
                </p>
                <button onClick={() => nav(14)}>Auditoria</button>
              </section>
            </>
          )}
          {[6, 7, 8].includes(shown) && (
            <>
              <ShopRead state={state} busy={busy} action={action} />
              {shop?.run && (
                <ShopPage
                  key={page + shop.run}
                  page={page}
                  shop={shop}
                  open={O}
                  fail={fail}
                />
              )}
            </>
          )}
          {[2, 3, 5].includes(shown) && (
            <SourcePanel
              key={shown}
              api={api}
              page={shown}
              paused={control.paused}
              read={read}
            />
          )}
          {shown === 22 && (
            <Desk api={api} paused={control.paused} read={read} />
          )}
          {shown === 21 && (
            <Readiness api={api} paused={control.paused} read={read} />
          )}
          {shown === 20 &&
            (state.official ? (
              <ProductionOps
                api={api}
                commercial={state.commercial}
                paused={control.paused}
                read={read}
              />
            ) : (
              <Operations
                api={api}
                paused={control.paused}
                scheduled={control.scheduled}
                invalidControl={control.invalidControl}
                read={read}
              />
            ))}
          {shown === 19 && (
            <Editor api={api} paused={control.paused} read={read} nav={nav} />
          )}
          {shown === 18 && (
            <Atelier api={api} paused={control.paused} read={read} />
          )}
          {shown === 17 && (
            <Validation
              api={api}
              paused={control.paused}
              read={read}
              nav={nav}
            />
          )}
          {unavailable[shown] && (
            <section>
              <h2>{shown === 16 ? "Não integrado" : "Sem dados verificados"}</h2>
              <p>{unavailable[shown]}</p>
              {shown === 16 && (
                <button onClick={() => nav(20)}>Ver procedimentos</button>
              )}
              {shown === 12 && (
                <button onClick={() => nav(17)}>Ver validação comercial</button>
              )}
              {shown === 9 && (
                <button onClick={() => nav(10)}>Abrir calculadora</button>
              )}
            </section>
          )}
          {shown === 10 && <CalculatorPanel official={!!state.official} />}
          {shown === 11 && (
            <section>
              <h2>Agenda e execução</h2>
              <p>
                {control.scheduled ? "Agenda configurada" : "Agenda desligada"}{" "}
                ·{" "}
                {control.paused
                  ? "pausa ativa"
                  : "sujeita aos limites do ambiente"}
                . A agenda não executa a assistência externa.
              </p>
              {state.allowSchedule && (
                <button
                  disabled={read || busy}
                  onClick={() =>
                    confirm("Confirmar alteração da agenda local?") &&
                    ctrl("scheduled", !control.scheduled)
                  }
                >
                  {control.scheduled
                    ? "Desligar agenda"
                    : "Ativar agenda local"}
                </button>
              )}
            </section>
          )}
          {shown === 13 && (
            <section>
              <h2>Relatório operacional</h2>
              <p>
                Pedidos, receita e lucro N/D. Confira os custos de chamadas
                registrados na aba Consumo da Central de agentes.
              </p>
            </section>
          )}
          {shown === 14 && <Grid rows={state.logs} label="Auditoria" open={O} />}
          {shown === 15 && (
            <section>
              <h2>Controles de acesso</h2>
              <p>
                Perfil {role} · nível {control.level} de {state.level}. As
                permissões externas dependem de autorização específica.
              </p>
              {state.official ? (
                <OfficialLevel
                  key={[
                    control.level,
                    state.level,
                    role,
                    control.invalidControl,
                  ].join("/")}
                  current={control.level}
                  maximum={state.level}
                  disabled={read || busy || !!control.invalidControl}
                  clear={() => {
                    E("");
                    N("");
                  }}
                  save={(value) => ctrl("level", value)}
                />
              ) : (
                <label>
                  Nível de autonomia{" "}
                  <select
                    disabled={read || busy}
                    value={control.level}
                    onChange={(e) =>
                      confirm("Confirmar alteração de nível?") &&
                      ctrl("level", Number(e.target.value))
                    }
                  >
                    {[1, 2, 3]
                      .filter((n) => n <= state.level)
                      .map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                  </select>
                </label>
              )}
              <p>
                {state.official
                  ? "Somente pesquisa oficial. O nível 2 permite uma consulta confirmada, sem ativar a agenda."
                  : "Diagnósticos de Shopify, CJ e OpenAI em Central de agentes → Conectividade."}
              </p>
            </section>
          )}
        </article>
      </main>
      {modal && (
        <div className="veil top" onClick={() => O(null)}>
          <section
            role="dialog"
            className="drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="line">
              <h2>Detalhes</h2>
              <button aria-label="Fechar" onClick={() => O(null)}>
                <X size={18} />
              </button>
            </div>
            {Object.entries(modal).map(([k, v]) => (
              <div className="detail" key={k}>
                <small>{k}</small>
                {typeof v === "string" && v.startsWith("https://") ? (
                  <a href={v} target="_blank" rel="noreferrer">
                    Abrir fonte ↗
                  </a>
                ) : (
                  <div>
                    {typeof v === "object"
                      ? JSON.stringify(v, null, 2)
                      : format(v, k)}
                  </div>
                )}
              </div>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

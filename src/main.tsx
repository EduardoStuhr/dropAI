import { Commercial } from "./Commercial";
import { Hub } from "./Hub";
import React, { useState as use, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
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
import { agents, finance, type Row, type Data } from "./core";
import "./style.css";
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
  "Simulador",
  "Automações",
  "Aprovações",
  "Relatórios",
  "Logs e auditoria",
  "Configurações",
  "Validação comercial",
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
  ScanLine,
];
const tabs: Record<number, string[]> = {
  2: ["Mercados", "Nichos"],
  3: ["Ranking", "Produtos", "Ofertas"],
  4: ["Concorrentes"],
  5: ["Fornecedores", "Cotações"],
  9: ["Projeções", "Piloto", "Sensibilidade", "Orçamentos", "Hipóteses"],
  13: [
    "Resumo",
    "Relatório",
    "Fontes",
    "Método",
    "Riscos",
    "Origem",
    "Notas",
    "Agentes",
    "APIs",
    "Ferramentas",
  ],
};
const roles = ["Mercado", "Produtos", "Suprimentos", "Coordenação"];
const av = [Compass, Orbit, Hexagon, Layers3];
const money = (x: number) =>
  x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (x: number) => (x * 100).toFixed(1).replace(".", ",") + "%";
const format = (v: any, k = ""): string =>
  v == null
    ? "—"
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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (r.status === 401 && path !== "login") throw Error("401");
  const j: any = await r.json();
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
function Chart({
  rows,
  selected,
  select,
}: {
  rows: Row[];
  selected: number;
  select: (q: number) => void;
}) {
  const v = rows.map((r) => r.profit),
    lo = Math.min(0, ...v),
    hi = Math.max(0, ...v),
    x = (i: number) => 56 + i * 112,
    y = (val: number) => 20 + ((hi - val) / (hi - lo || 1)) * 147;
  const points = v.map((a, i) => x(i) + "," + y(a)).join(" ");
  return (
    <svg
      className="chart"
      viewBox="0 0 547 204"
      aria-label="Resultado por pedidos mensais"
    >
      <defs>
        <linearGradient id="fade" x2="0" y2="1">
          <stop stopColor="#39dbb1" stopOpacity=".32" />
          <stop offset="1" stopColor="#39dbb1" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {[0, 0.333, 0.666, 1].map((f) => {
        let n = lo + (hi - lo) * f;
        return (
          <g key={f}>
            <path
              d={"M50 " + y(n) + "H527"}
              stroke="#283443"
              strokeDasharray="3 5"
            />
            <text x={43} y={y(n) + 4} textAnchor="end">
              {Intl.NumberFormat("pt-BR", { notation: "compact" }).format(n)}
            </text>
          </g>
        );
      })}
      <polygon
        points={x(0) + "," + y(0) + " " + points + " " + x(4) + "," + y(0)}
        fill="url(#fade)"
      />
      <polyline
        points={points}
        stroke="#41e1b7"
        strokeWidth="2.5"
        fill="none"
      />
      {rows.map((a, i) => (
        <g
          key={i}
          tabIndex={0}
          role="button"
          onKeyDown={(e) => {
            if (e.key === "Enter") select(a.q);
          }}
          onClick={() => select(a.q)}
          style={{ cursor: "pointer" }}
        >
          <title>{a.q + " pedidos • " + money(a.profit)}</title>
          {selected === a.q && (
            <line
              x1={x(i)}
              x2={x(i)}
              y1={y(a.profit)}
              y2={173}
              stroke="#66dabb"
              strokeDasharray="4 3"
            />
          )}
          <circle
            cx={x(i)}
            cy={y(a.profit)}
            r={selected === a.q ? 6 : 4}
            fill="#102a29"
            stroke="#56efc9"
            strokeWidth={2}
          />
          <rect
            x={x(i) - 37}
            y="0"
            width="74"
            height="204"
            fill="transparent"
          />
          <text x={x(i)} y="195" textAnchor="middle">
            {a.q}
          </text>
        </g>
      ))}
    </svg>
  );
}
const first = ["Piloto", "Hipóteses", "Ranking", "Origem", "Mercados"];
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
  const unavailable = page === 7 && !shop.policy?.locations;
  useEffect(() => {
    let live = true;
    if (!unavailable) {
      S(undefined);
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
        .catch(fail);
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
        (data ? (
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
const Simulation = React.lazy(() => import("./sim/Simulation"));
const Marketing = React.lazy(() => import("./marketing/Marketing"));
const Studio = React.lazy(() => import("./studio/Studio"));
function App() {
  const [hub, showHub] = use(() => location.hash === "#agentes");
  const [simulation, showSimulation] = use(
    () => location.hash === "#simulacao",
  );
  const [marketing, showMarketing] = use(() => location.hash === "#marketing");
  const [studio, openStudio] = use(() => location.hash.startsWith("#estudio/"));
  useEffect(() => {
    const update = () => {
      openStudio(location.hash.startsWith("#estudio/"));
      showMarketing(location.hash === "#marketing");
      showHub(location.hash === "#agentes");
      showSimulation(location.hash === "#simulacao");
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const studioLink = (
    <a
      className="studio-entry"
      href="#estudio/A/comparar"
      onClick={() => M(false)}
    >
      Estúdio de marca
    </a>
  );
  const [state, set] = use<Row | null>(),
    [data, D] = use<Data>({}),
    [page, P] = use(0),
    [tab, T] = use(""),
    [menu, M] = use(false),
    [busy, B] = use(false),
    [error, E] = use(""),
    [note, N] = use(""),
    [modal, O] = use<Row | null>(null);
  const [idx, J] = use(0),
    [scenario, H] = use(1),
    [qty, Q] = use(50),
    [changes, C] = use<Row>({}),
    [ai, U] = use(0);
  const fail = (e: Error) => {
    if (e.message === "401") {
      set(null);
      D({});
      O(null);
    } else E(e.message);
  };
  const load = async (keys: string[]) => {
    const d = await api(
      "data?" + keys.map((k) => "k=" + encodeURIComponent(k)).join("&"),
    );
    D((old) => ({ ...old, ...d }));
  };
  const refresh = async () => {
    const s = await api("state");
    set(s);
    return s;
  };
  useEffect(() => {
    refresh()
      .then(() => load(first))
      .catch(fail);
  }, []);
  useEffect(() => {
    if (state && tab && !data[tab]) load([tab]).catch(fail);
  }, [tab, state?.role]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => N(""), 3800);
    return () => clearTimeout(timer);
  }, [note]);
  function nav(i: number) {
    P(i);
    T(tabs[i]?.[0] || "");
    M(false);
    O(null);
    E("");
    window.scrollTo(0, 0);
  }
  async function action(path: string, body: Row = {}) {
    B(true);
    E("");
    try {
      const result = await api(path, body);
      if (path === "logout") {
        set(null);
        D({});
        C({});
        nav(0);
        return;
      }
      if (path === "login") await load(first);
      await refresh();
      N(
        body.actor === "Shopify"
          ? result.replayed
            ? "Lote já recebido"
            : result.complete
              ? "Retrato validado e publicado"
              : "Lote salvo. Continue a leitura."
          : path === "run"
            ? "Execução concluída"
            : "Alteração confirmada",
      );
    } catch (e) {
      fail(e as Error);
      if (state) await refresh().catch(fail);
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
  if (state && simulation)
    return (
      <React.Suspense fallback={<p role="status">Carregando simulação…</p>}>
        <Simulation
          api={api}
          paused={state.control.paused}
          onUnauthorized={() => set(null)}
        />
      </React.Suspense>
    );
  if (state && marketing)
    return (
      <React.Suspense fallback={<p role="status">Carregando marketing…</p>}>
        <Marketing
          api={api}
          paused={state.control.paused}
          onUnauthorized={() => set(null)}
        />
      </React.Suspense>
    );
  if (state && studio)
    return (
      <React.Suspense fallback={<p role="status">Carregando estúdio…</p>}>
        <Studio
          api={api}
          paused={state.control.paused}
          onUnauthorized={() => set(null)}
        />
      </React.Suspense>
    );
  if (state && data.Piloto && (!data.Piloto.length || !data.Hipóteses?.length))
    return (
      <main className="review-shell">
        <div className="line">
          <Brand />
          <a className="studio-entry" href="#agentes">
            Central de agentes
          </a>
          {studioLink}
          <a
            className="studio-entry"
            href="#simulacao"
            onClick={() => M(false)}
          >
            Central de simulação
          </a>
          <a
            className="studio-entry"
            href="#marketing"
            onClick={() => M(false)}
          >
            Estúdio de marketing
          </a>
          <button onClick={() => action("logout")}>Sair</button>
        </div>
        {error && <p role="alert">{error}</p>}
        <Commercial
          api={api}
          admin={state.role === "Admin"}
          paused={state.control.paused}
          fail={fail}
        />
      </main>
    );
  if (!state || !data.Piloto?.length || !data.Hipóteses?.length)
    return (
      <main className="login">
        <section>
          <Brand />
          <p>
            {error ||
              (!state
                ? "Autenticando…"
                : "Aguardando importação dos dados da pesquisa…")}
          </p>
          <button onClick={() => location.reload()}>Recarregar</button>
        </section>
      </main>
    );
  const { logs, control, role, shop, usage } = state,
    read = role !== "Admin",
    blocked = busy || read || control.paused;
  const p = { ...data.Piloto[idx], ...changes },
    h = { ...data.Hipóteses[scenario], ...changes };
  const result = (q: number) => ({ ...finance(p, h, q, ai), q }),
    f = result(qty);
  const select = (
    <div className="row">
      <select
        aria-label="Produto simulado"
        value={idx}
        onChange={(e) => {
          J(+e.target.value);
          C({});
        }}
      >
        {data.Piloto.map((r, i) => (
          <option key={i} value={i}>
            {r.Produto}
          </option>
        ))}
      </select>
      <select
        aria-label="Cenário"
        value={scenario}
        onChange={(e) => {
          H(+e.target.value);
          C({});
        }}
      >
        {data.Hipóteses.map((r, i) => (
          <option key={i} value={i}>
            {r.Cenário}
          </option>
        ))}
      </select>
    </div>
  );
  const kpi = (a: string, b: string, c: string, warn = false) => (
    <section className="kpi" key={a}>
      <small>{a}</small>
      <strong className={warn ? "neg" : ""}>{b}</strong>
      <small>{c}</small>
    </section>
  );
  const stats = (
    <div className="stats">
      {kpi("Faturamento", money(f.revenue), qty + " pedidos projetados")}
      {kpi(
        "Contribuição",
        pct(f.margin),
        money(f.mc) + " por pedido",
        f.mc < 0,
      )}
      {kpi(
        "Lucro operacional",
        money(f.profit),
        "Após " + money(f.fixed) + " de fixos",
        f.profit < 0,
      )}
      {kpi(
        "Capital de giro",
        money(f.cash),
        h["Dias de caixa"] + " dias de cobertura",
      )}
    </div>
  );
  const agentCard = (i: number, mini = false) => {
    const a = agents[i],
      Icon = av[i],
      last = logs.find((l: Row) => l.actor === a);
    return (
      <div key={a} className={"agent tone" + i}>
        <div className="line">
          <div className="row">
            <span className="avatar">
              <Icon size={19} />
            </span>
            <div>
              <b>{a}</b>
              <small>{roles[i]}</small>
            </div>
          </div>
          {mini ? (
            <button onClick={() => nav(1)}>
              {control.paused ? "Pausado" : last?.status || "Pronto"}
              <ChevronRight size={14} />
            </button>
          ) : (
            <button
              disabled={blocked}
              onClick={() => action("run", { actor: a })}
            >
              <Play size={14} />
              Executar
            </button>
          )}
        </div>
        {!mini && (
          <>
            <p>
              {
                [
                  "Mapear sinais de procura e saturação.",
                  "Comparar ofertas e recalcular o ranking.",
                  "Revisar fretes, cotações e saldos.",
                  "Executar as três análises e consolidar riscos.",
                ][i]
              }
            </p>
            <small>
              {last
                ? last.at + " UTC • " + last.status
                : "Sem execução registrada"}
            </small>
            <p>{last?.summary}</p>
            <div className="row">
              {last && (
                <button
                  onClick={() =>
                    api("result?id=" + last.id)
                      .then(O)
                      .catch(fail)
                  }
                >
                  Ver resultado
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  };
  const grid = (a: Row[], label: string) => (
    <Grid rows={a} label={label} key={label} open={O} />
  );
  const audit = (
    <Grid
      label="Histórico"
      rows={logs}
      open={(r) =>
        api("result?id=" + r.id)
          .then((v) => O({ ...r, ...v }))
          .catch(fail)
      }
    />
  );
  const status = (title: string, txt: string, btn?: React.ReactNode) => (
    <section className="line">
      <div>
        <b>{title}</b>
        <p>{txt}</p>
      </div>
      {btn}
    </section>
  );
  const stop = (
    <button
      className={control.paused ? "primary" : "stop"}
      disabled={read}
      onClick={() => ctrl("paused", !control.paused)}
    >
      {control.paused ? <Play size={14} /> : <Pause size={14} />}
      {control.paused ? "Retomar" : "Interromper"}
    </button>
  );
  const progress = shop?.last;
  const resume = progress?.state === "open";
  const sync = (
    <button
      disabled={blocked || !state.connected}
      onClick={() =>
        action("run", {
          actor: "Shopify",
          run: resume ? progress.run : crypto.randomUUID(),
          page: resume ? progress.pages : 0,
        })
      }
    >
      <RefreshCw size={14} />
      {resume ? "Continuar lote" : "Iniciar leitura"}
    </button>
  );
  const inputs = (keys: string[], obj: Row) => (
    <>
      {keys.map((k) => (
        <label key={k}>
          {k}
          <input
            type="number"
            min={k === "Preço teste R$" ? 1 : 0}
            max={k.includes("%") ? 100 : 100000}
            step="any"
            value={Number((obj[k] * (k.includes("%") ? 100 : 1)).toFixed(4))}
            onChange={(e) =>
              C({
                ...changes,
                [k]:
                  Math.min(
                    +e.target.max,
                    Math.max(+e.target.min, +e.target.value),
                  ) / (k.includes("%") ? 100 : 1),
              })
            }
          />
        </label>
      ))}
    </>
  );
  const current = pages[page];
  return (
    <>
      <aside className={menu ? "shown" : ""}>
        <Brand />
        <nav>
          {studioLink}
          <a
            className="studio-entry"
            href="#simulacao"
            onClick={() => M(false)}
          >
            Central de simulação
          </a>
          <a
            className="studio-entry"
            href="#marketing"
            onClick={() => M(false)}
          >
            Estúdio de marketing
          </a>
          {pages.map((a, i) => {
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
                  className={page === i ? "active" : ""}
                  onClick={() => nav(i)}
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
              • {control.market || "Brasil"} •{" "}
              {control.scheduled ? "Agenda diária" : "Execução manual"}
            </span>
          </div>
          <div className="row">
            <button
              aria-label="Atualizar"
              onClick={() => refresh().catch(fail)}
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
              <small>
                {[0, 2, 3, 4, 5, 9, 10, 13].includes(page)
                  ? "Pesquisa de referência • " +
                    data.Origem[0].data +
                    " • sem vendas confirmadas"
                  : "Operação privada • " +
                    (control.paused
                      ? "Rotinas pausadas"
                      : "Nenhuma ação comercial automática")}
              </small>
            </div>
            {[0, 10].includes(page) && select}
          </div>
          {(busy || error || note || control.paused) && (
            <div role="status" className={error ? "notice neg" : "notice"}>
              {error ||
                (busy ? "Processando…" : note || "Automações interrompidas")}
            </div>
          )}
          {page === 16 && (
            <Commercial
              api={api}
              admin={!read}
              paused={control.paused}
              fail={fail}
            />
          )}
          {[0, 3, 5, 10, 12, 13].includes(page) && (
            <button
              className="primary"
              style={{ justifySelf: "start" }}
              onClick={() => nav(16)}
            >
              <ScanLine size={15} />
              Validação comercial • 006A
            </button>
          )}
          {page === 0 && (
            <>
              <div className="caption">
                Cenário simulado • {p.Produto}{" "}
                {Object.keys(changes).length > 0 ? "• personalizado" : ""}
              </div>
              {stats}
              <div className="split">
                <section>
                  <div className="line">
                    <h2>Resultado por volume</h2>
                    <button onClick={() => nav(10)}>
                      Simular <ArrowUpRight size={15} />
                    </button>
                  </div>
                  <p>Lucro mensal em R$ • {qty} pedidos</p>
                  <Chart
                    rows={[10, 50, 100, 500, 1000].map(result)}
                    selected={qty}
                    select={Q}
                  />
                  <small>Selecione um ponto para explorar o cenário.</small>
                </section>
                <section>
                  <div className="line">
                    <h2>Agentes</h2>
                    <small>{state.ai ? "IA opcional" : "Regras locais"}</small>
                  </div>
                  {[3, 0, 1, 2].map((i) => agentCard(i, true))}
                </section>
              </div>
              <section>
                <div className="line">
                  <h2>Prioridades de pesquisa</h2>
                  <button onClick={() => nav(3)}>
                    Ver 50 produtos <ArrowUpRight size={15} />
                  </button>
                </div>
                {data.Ranking.slice(0, 4).map((r, i) => (
                  <button key={i} className="rank" onClick={() => O(r)}>
                    <small>0{i + 1}</small>
                    <b>{r.Produto}</b>
                    <span>
                      <i style={{ width: r["Total /100"] + "%" }} />
                    </span>
                    {r["Total /100"]}/100
                    <ChevronRight size={15} />
                  </button>
                ))}
              </section>
            </>
          )}
          {page === 1 && (
            <>
              <Hub
                api={api}
                refresh={refresh}
                read={read}
                control={control}
                fail={fail}
                nav={nav}
              />
              <details>
                <summary>Análises da Fase 03 e feed externo</summary>
                <div className="cards">
                  {[3, 0, 1, 2].map((i) => (
                    <section key={i}>{agentCard(i)}</section>
                  ))}
                </div>
                {audit}
              </details>
            </>
          )}
          {tabs[page] && (
            <>
              {page === 9 &&
                status(
                  "Projeções sem receita realizada",
                  "Modelos independentes. Não some diferentes cenários. Valores negativos aparecem em vermelho.",
                )}
              <div className="row">
                {tabs[page].map((k) => (
                  <button
                    key={k}
                    className={tab === k ? "active" : ""}
                    onClick={() => T(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
              {data[tab] ? grid(data[tab], tab) : <p>Carregando…</p>}
            </>
          )}
          {[6, 7, 8].includes(page) && (
            <>
              {status(
                state.connected
                  ? "Leitura configurada • validação por lote"
                  : "Shopify • leitura desativada",
                shop?.run
                  ? "Retrato " +
                      shop.origin +
                      " • " +
                      new Date(shop.at).toLocaleString("pt-BR") +
                      " • " +
                      state.events +
                      " eventos pendentes"
                  : "Nenhum retrato validado. Pedidos fora do escopo.",
                sync,
              )}
              {progress && (
                <section>
                  <h2>Última sincronização</h2>
                  <p>
                    {progress.pages} lotes •{" "}
                    {progress.state === "complete"
                      ? "Completa"
                      : progress.state === "failed"
                        ? "Interrompida"
                        : "Em preparação"}{" "}
                    • {progress.points} pontos informados nas páginas
                  </p>
                  {progress.error && <p className="neg">{progress.error}</p>}
                  {progress.resume > Date.now() && (
                    <p>
                      Retomar após{" "}
                      {new Date(progress.resume).toLocaleString("pt-BR")}
                    </p>
                  )}
                  {progress.policy && (
                    <small>
                      Concedidos •{" "}
                      {progress.policy.granted.join(", ") || "nenhum"}
                      <br />
                      Ausentes •{" "}
                      {progress.policy.missing.join(", ") || "nenhum"}
                      <br />
                      Excedentes •{" "}
                      {progress.policy.extra.join(", ") || "nenhum"}
                    </small>
                  )}
                </section>
              )}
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
          {page === 10 && (
            <>
              {stats}
              <section>
                <div className="line">
                  <h2>Premissas editáveis</h2>
                  <button
                    onClick={() => {
                      C({});
                      U(0);
                      Q(50);
                    }}
                  >
                    Restaurar
                  </button>
                </div>
                <div className="fields">
                  <label>
                    Pedidos mensais
                    <input
                      type="number"
                      value={qty}
                      onChange={(e) =>
                        Q(
                          Math.min(
                            100000,
                            Math.max(1, Math.round(+e.target.value)),
                          ),
                        )
                      }
                    />
                  </label>
                  {inputs(["Preço teste R$", "Custo alvo R$", "Frete R$"], p)}
                  {inputs(
                    Object.keys(h).filter(
                      (k) => k !== "Cenário" && !k.includes("×"),
                    ),
                    h,
                  )}
                  <label>
                    IA mensal R$
                    <input
                      type="number"
                      value={ai}
                      onChange={(e) =>
                        U(Math.min(100000, Math.max(+e.target.value, 0)))
                      }
                    />
                  </label>
                </div>
                <p>
                  Multiplicadores do cenário • preço ×{h["Preço ×"]} • custo ×
                  {h["Produto ×"]} • frete ×{h["Frete ×"]}
                </p>
              </section>
              <div className="stats">
                {kpi("Ticket médio", money(f.price), "Por pedido")}
                {kpi(
                  "CAC máximo",
                  money(f.max),
                  "Com custos fixos",
                  f.max <= 0,
                )}
                {kpi(
                  "ROAS",
                  f.roas?.toFixed(2) || "—",
                  "Equilíbrio " + (f.minimum?.toFixed(2) || "inviável"),
                )}
                {kpi(
                  "Equilíbrio",
                  f.breakEven?.toString() || "Inviável",
                  "Pedidos / mês",
                )}
              </div>
              {f.profit < 0 && (
                <p className="notice neg">
                  Déficit projetado. Revise frete, preço e aquisição antes de
                  investir.
                </p>
              )}
            </>
          )}
          {page === 11 && (
            <>
              {status(
                "Rotina de pesquisa • horário de Brasília",
                control.scheduled
                  ? "Agenda habilitada. Pausar impede novas etapas."
                  : "Agenda desativada. Sem execução comercial.",
                <button
                  disabled={read || control.paused}
                  onClick={() => ctrl("scheduled", !control.scheduled)}
                >
                  {control.scheduled ? "Desativar" : "Agendar pesquisa"}
                </button>,
              )}
              {status(
                "Limites",
                "40 análises legadas por dia • " +
                  state.budget +
                  " chamadas de IA por dia no máximo • parada cooperativa entre etapas.",
                stop,
              )}
            </>
          )}
          {page === 12 && (
            <>
              {status(
                "Revisão de riscos",
                "Uma decisão registra a revisão. Nenhuma ação é enviada à loja. Nível 2 necessário para gerar novas solicitações.",
              )}
              {state.approvals.length === 0 ? (
                <p>Sem solicitações.</p>
              ) : (
                state.approvals.map((a: Row) => (
                  <section key={a.id}>
                    <h2>{a.title}</h2>
                    <p>
                      {a.state} • {a.at}
                    </p>
                    {a.state === "Pendente" &&
                      ["Aprovada", "Recusada"].map((v) => (
                        <button
                          key={v}
                          disabled={read}
                          onClick={() =>
                            action("decision", { id: a.id, value: v })
                          }
                        >
                          {v}
                        </button>
                      ))}
                  </section>
                ))
              )}
            </>
          )}
          {page === 14 && audit}
          {page === 15 && (
            <>
              {status(
                "Autonomia",
                "1 • Análise local   /   2 • IA e pesquisa   /   3 • IA supervisionada",
                <select
                  disabled={read}
                  value={control.level}
                  onChange={(e) => ctrl("level", +e.target.value)}
                >
                  {[1, 2, 3].map((k) => (
                    <option key={k} value={k} disabled={k > state.level}>
                      Nível {k}
                    </option>
                  ))}
                </select>,
              )}
              {status(
                "Mercado dos sinais externos",
                "O histórico de preços continua em reais.",
                <select
                  disabled={read}
                  value={control.market || "Brasil"}
                  onChange={(e) => ctrl("market", e.target.value)}
                >
                  {data.Mercados.map((r) => (
                    <option key={r.Mercado}>{r.Mercado}</option>
                  ))}
                </select>,
              )}
              {status(
                "Shopify Admin",
                state.connected
                  ? "Credenciais configuradas. Verifique a sincronização."
                  : "Desativada até validação segura. Sem acesso a pedidos.",
                sync,
              )}
              {status(
                "OpenAI",
                state.ai
                  ? "Confira limites e diagnóstico na Central de agentes"
                  : "Sem autorização de consumo. Nenhuma chamada automática.",
              )}
              {status(
                "Inteligência externa",
                state.feed
                  ? "Endereço configurado. Consulte o histórico."
                  : "Feed de demanda e estoque pendente.",
              )}
              {status(
                "Banco D1",
                "Pesquisa importada • " +
                  data.Origem.length +
                  " arquivos de origem.",
              )}
            </>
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
              <button onClick={() => O(null)}>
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

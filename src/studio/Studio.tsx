import React, { useEffect, useState, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Menu,
  X,
  CheckCheck,
  Grid2X2,
  MoveUpRight,
  Search,
  ChevronDown,
  Plus,
  Minus,
  Scan,
  Smile,
  Layers,
  Box,
} from "lucide-react";
import { Art, Mark } from "./Art";
import {
  letters,
  concepts,
  revision,
  drafts,
  common,
  topics,
  reasons,
  comments,
  decisions,
  filterDrafts,
  route,
  type Concept,
} from "./model";
import { fonts } from "./fonts";
import { observations, consulted } from "../research";
import "./studio.css";
for (const [name, weight, style, content] of fonts) {
  const face = new FontFace(
    name,
    Uint8Array.from(atob(content), (ch) => ch.charCodeAt(0)),
    { weight, style },
  );
  document.fonts.add(face);
  face
    .load()
    .catch(() => (document.documentElement.dataset.typeFallback = "true"));
}
type Draft = (typeof drafts)[number];
type Api = (path: string, b?: Record<string, unknown>) => Promise<any>;
type Props = { api?: Api; paused?: boolean; onUnauthorized?: () => void };
type LinkProps = {
  c: Concept;
  to: string;
  children: React.ReactNode;
  className?: string;
};
function Link({ c, to, children, className }: LinkProps) {
  return (
    <a className={className} href={"#estudio/" + c + "/" + to}>
      {children}
    </a>
  );
}
const linkNames = [
  ["inicio", "Início"],
  ["catalogo", "Catálogo"],
  ["dupla", "Kit"],
  ["sobre", "Sobre"],
  ["ajuda", "Ajuda"],
];
function Nav({ c, path }: { c: Concept; path: string }) {
  const [shown, S] = useState(false),
    toggle = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="s-nav"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          S(false);
          toggle.current?.focus();
        }
      }}
    >
      <Link c={c} to="inicio" className="s-logo">
        <Mark c={c} />
      </Link>
      <button
        ref={toggle}
        className="s-menu"
        aria-expanded={shown}
        aria-controls="links"
        onClick={() => S(!shown)}
      >
        {shown ? <X /> : <Menu />}
        {shown ? "Fechar" : "Menu"}
      </button>
      <nav
        aria-label="Loja demonstrativa"
        id="links"
        className={shown ? "open" : ""}
      >
        {linkNames.map(([to, label]) => (
          <a
            key={to}
            href={"#estudio/" + c + "/" + to}
            aria-current={path === to ? "page" : undefined}
            onClick={() => S(false)}
          >
            {label}
          </a>
        ))}
      </nav>
      <Link className="s-icon" c={c} to="catalogo">
        <Search size={19} /> Explorar
      </Link>
    </div>
  );
}
function ShopCard({ c, item: d }: { c: Concept; item: Draft }) {
  return (
    <Link c={c} to={d.slug} className={"s-product p-" + d.slug}>
      <div className="s-figure">
        <span>{c === "B" ? d.id : d.category}</span>
        <Art c={c} what={d.slug} />
      </div>
      <div>
        <h3>{d.name}</h3>
        <span aria-hidden="true">
          <ArrowUpRight />
        </span>
      </div>
      <p>{d.line}</p>
    </Link>
  );
}
function Home({ c }: { c: Concept }) {
  const m = concepts[c];
  const [focus, F] = useState(1);
  const selected = drafts[focus];
  const go = (
    <Link c={c} to="catalogo" className="s-cta">
      Ver catálogo <ArrowRight size={19} />
    </Link>
  );
  return (
    <>
      {c === "A" ? (
        <div className="s-hero editorial">
          <Art c={c} scene what="dupla" />
          <div className="s-message">
            <span className="s-kicker">
              Caderno de objetos &nbsp; / &nbsp; 01
            </span>
            <h1>
              O lugar das
              <br />
              <em>pequenas</em>
              <br />
              coisas.
            </h1>
            {go}
          </div>
          <span className="s-credit">01 — Um estudo de formas e luz</span>
        </div>
      ) : c === "B" ? (
        <div className="s-hero index">
          <div className="index-title">
            <div>
              <span className="s-kicker">
                SISTEMA 01 &nbsp; / &nbsp; EXPLORAR
              </span>
              <h1>
                {m.headline}
                <i>.</i>
              </h1>
            </div>
            {go}
          </div>
          <div className="diagram">
            <div className="drawing">
              <span>FIG. 0{focus + 1} &nbsp; / &nbsp; SEM ESCALA</span>
              <Art c={c} what={selected.slug} />
              <span>+ &nbsp; {selected.sku}</span>
            </div>
            <div className="index-list">
              <p>{m.intro}</p>
              {drafts.slice(0, 3).map((d, i) => (
                <button
                  key={d.slug}
                  aria-pressed={focus === i}
                  onClick={() => F(i)}
                >
                  <small>0{i + 1}</small>
                  {d.name}
                  <Plus size={18} />
                </button>
              ))}
              <Link c={c} to={selected.slug}>
                Abrir ficha <MoveUpRight size={20} />
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="s-hero joy">
          <div className="float left">
            <Art c={c} what="cabos" />
          </div>
          <div className="float right">
            <Art c={c} what="rolo" />
          </div>
          <div className="joy-copy">
            <span className="pill">
              <Smile size={20} /> Turma dos objetos
            </span>
            <h1>
              Cada coisa
              <br />
              no seu
              <br />
              <em>cantinho!</em>
            </h1>
            {go}
          </div>
          <svg aria-hidden="true" className="scrawl" viewBox="0 0 120 75">
            <path
              d="M3 34Q46 -14 38 33Q23 76 67 32Q109 0 80 60L112 45"
              stroke="currentColor"
              strokeWidth="7"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <span className="sun">✳</span>
        </div>
      )}
      <div className="s-pad">
        <div className="s-row intro">
          <h2>
            {c === "A"
              ? "Objetos em cena"
              : c === "B"
                ? "01 / Categorias"
                : "Conheça a turma"}
          </h2>
          <p>
            {c === "B"
              ? "Cada objeto tem uma ficha. Os desenhos são estudos visuais sem escala."
              : m.intro}
          </p>
        </div>
        <div className="s-categories">
          {drafts.map((d, i) => (
            <Link c={c} to={"catalogo/" + i} key={d.slug}>
              {d.category}
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </div>
        <div className="product-grid">
          {drafts.slice(0, 3).map((d) => (
            <ShopCard key={d.slug} c={c} item={d} />
          ))}
        </div>
        <div className="s-kit">
          <Art c={c} what="dupla" />
          <div>
            <span className="s-kicker">Estudo de conjunto</span>
            <h2>
              {c === "A"
                ? "Em companhia."
                : c === "B"
                  ? "02 / Duas peças de um sistema"
                  : "Dupla à vista!"}
            </h2>
            <p>
              {drafts[3].line} Não há previsão de envio conjunto ou economia.
            </p>
            <Link className="s-cta" c={c} to="dupla">
              Conhecer o kit <ArrowRight size={18} />
            </Link>
          </div>
        </div>
        <FAQ />
      </div>
    </>
  );
}
function FAQ() {
  return (
    <div className="s-faq">
      <h2>Perguntas frequentes</h2>
      {[
        [
          "Posso comprar algum item?",
          "Esta é uma demonstração. Não há ofertas, reservas ou vendas.",
        ],
        [
          "As ilustrações mostram produtos reais?",
          "São desenhos conceituais. Formas, cores e detalhes não representam especificações verificadas.",
        ],
        [
          "O kit tem envio conjunto?",
          "Não há custos, modalidades de entrega ou condições do conjunto confirmadas.",
        ],
        [
          "Como funcionariam atendimento e trocas?",
          "As políticas, os canais e os responsáveis ainda estão em revisão.",
        ],
      ].map(([q, a]) => (
        <details key={q}>
          <summary>
            {q}
            <ChevronDown size={19} />
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
function Catalog({ c, arg }: { c: Concept; arg: string }) {
  const cat = /^\d$/.test(arg) ? drafts[Number(arg)]?.category || "" : "";
  const [q, Q] = useState("");
  function choose(category: string) {
    const index = drafts.findIndex((d) => d.category === category);
    history.replaceState(
      null,
      "",
      "#estudio/" + c + "/catalogo" + (index < 0 ? "" : "/" + index),
    );
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  const results = filterDrafts(q, cat);
  return (
    <div className="s-pad">
      <h1>Catálogo</h1>
      <p>Rascunhos de objetos • sem disponibilidade real</p>
      <div className="s-filters">
        <label>
          <Search size={18} />
          <input
            type="search"
            maxLength={60}
            autoComplete="off"
            placeholder="Buscar objetos"
            aria-label="Buscar objetos"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
        </label>
        {["", ...drafts.map((d) => d.category)].map((x) => (
          <button key={x} aria-pressed={cat === x} onClick={() => choose(x)}>
            {x || "Todos"}
          </button>
        ))}
      </div>
      <p role="status">
        {results.length
          ? results.length + " rascunho(s)"
          : "Nenhum objeto encontrado."}
      </p>
      {results.length ? (
        <div className="product-grid">
          {results.map((d) => (
            <ShopCard c={c} item={d} key={d.slug} />
          ))}
        </div>
      ) : (
        <button
          className="s-cta"
          onClick={() => {
            Q("");
            choose("");
          }}
        >
          Limpar filtros
        </button>
      )}
    </div>
  );
}
function Detail({ c, d }: { c: Concept; d: Draft }) {
  const [v, V] = useState(0),
    [zoom, Z] = useState(false);
  return (
    <div className="s-pad">
      <Link c={c} to="catalogo" className="s-back">
        <ArrowLeft size={18} />
        Catálogo
      </Link>
      <div className="s-detail">
        <div className="s-gallery">
          <div className={"s-figure p-" + d.slug}>
            <Art c={c} what={d.slug} view={zoom ? 1 : v} />
            <button aria-pressed={zoom} onClick={() => Z(!zoom)}>
              {zoom ? <Minus size={18} /> : <Plus size={18} />}
              {zoom ? "Reduzir" : "Ampliar"}
            </button>
          </div>
          <div className="s-views">
            {["Vista geral", "Detalhe", "Outro ângulo"].map((x, i) => (
              <button
                key={x}
                aria-pressed={v === i && !zoom}
                onClick={() => {
                  V(i);
                  Z(false);
                }}
              >
                {x}
              </button>
            ))}
          </div>
          <p>Ilustração demonstrativa • não é foto de produto.</p>
        </div>
        <div className="s-info">
          <span className="s-kicker">
            {d.category} &nbsp; / &nbsp; {d.id}
          </span>
          <h1>{d.name}</h1>
          <p>{d.line}</p>
          <p>
            <b>Em revisão</b> • {d.note}
          </p>
          <details open>
            <summary>
              Registro do rascunho <ChevronDown size={18} />
            </summary>
            <p>
              {d.sku} · {d.version} · {d.status} · Revisão{" "}
              {d.review.toLowerCase()}
            </p>
            <Link c={c} to={"fontes/" + d.slug}>
              {d.source} <ArrowUpRight size={16} />
            </Link>
          </details>
          {common.map((x) => (
            <details key={x}>
              <summary>
                {x}
                <ChevronDown size={18} />
              </summary>
              <p>
                Informações pendentes de verificação e revisão profissional.
              </p>
            </details>
          ))}
          {d.slug === "dupla" && (
            <div className="s-views">
              {drafts.slice(0, 2).map((x) => (
                <Link key={x.slug} c={c} to={x.slug}>
                  {x.name} <ArrowUpRight size={16} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
function Sources({ c, arg }: { c: Concept; arg: string }) {
  const d = drafts.find((x) => x.slug === arg) ?? drafts[0];
  return (
    <div className="s-pad">
      <Link c={c} to={d.slug} className="s-back">
        <ArrowLeft size={18} />
        {d.name}
      </Link>
      <h1>Evidências 006A</h1>
      <p>
        Referências documentais consultadas em {consulted}. Não comprovam
        equivalência de variante, disponibilidade, fornecedor ou demanda.
        Nenhuma consulta externa nesta tela.
      </p>
      {observations
        .filter((f) => d.refs.includes(f.product))
        .map((f) => (
          <div key={f.id} className="s-source">
            <b>
              {f.id} · {f.source}
            </b>
            <p>
              {f.variant} · {f.category} · confiança {f.confidence}
            </p>
          </div>
        ))}
    </div>
  );
}
function Info({ c, help }: { c: Concept; help: boolean }) {
  return (
    <div className="s-pad s-copy">
      <h1>{help ? "Ajuda e contato" : "Sobre " + concepts[c].name}</h1>
      {help ? (
        <>
          <p>
            Atendimento demonstrativo. Não há canal de envio ou coleta de dados
            nesta versão.
          </p>
          <FAQ />
          <h2>Políticas em revisão</h2>
          {common.slice(2).map((x) => (
            <p key={x}>{x} • pendente.</p>
          ))}
        </>
      ) : (
        <>
          <p>{concepts[c].intro}</p>
          <Art c={c} what="dupla" />
          <h2>Uma ideia em construção</h2>
          <p>
            {concepts[c].value} Nome, identidade e catálogo estão em estudo.
            Ainda não há marca ou linha de produtos definida.
          </p>
          <Link c={c} to="catalogo" className="s-cta">
            Ver catálogo <ArrowRight size={18} />
          </Link>
        </>
      )}
    </div>
  );
}
function Compare() {
  const [area, A] = useState("Conceito");
  return (
    <div className="s-desk">
      <div className="s-kicker">Estúdio de marca · {revision}</div>
      <h1>Três direções em estudo</h1>
      <p>
        Nenhum nome teve disponibilidade jurídica confirmada. A comparação não
        seleciona uma marca ou um nicho.
      </p>
      <div className="desk-switch">
        {["Conceito", "Sistema visual", "Textos"].map((x) => (
          <button key={x} aria-pressed={area === x} onClick={() => A(x)}>
            {x}
          </button>
        ))}
      </div>
      <div className="s-comparison">
        {letters.map((c) => {
          const m = concepts[c];
          return (
            <div className="s-board" key={c}>
              <div className={"s-poster look-" + c}>
                <Mark c={c} />
                <Art
                  c={c}
                  what={c === "A" ? "dupla" : c === "B" ? "cabos" : "rolo"}
                />
              </div>
              <div className="s-board-content">
                <h2>
                  {c} · {m.tone}
                </h2>
                {area === "Conceito" ? (
                  <>
                    <p>{m.value}</p>
                    <b>Para quem</b>
                    <p>{m.audience}</p>
                    <b>Vantagem e limite</b>
                    <p>
                      {m.plus} {m.minus}
                    </p>
                  </>
                ) : area === "Sistema visual" ? (
                  <>
                    <p>{m.art}</p>
                    <b>{m.face}</b>
                    <p>{m.voice}</p>
                    <div className="swatches">
                      {m.colors.map((x) => (
                        <span key={x}>
                          <i style={{ background: x }} />
                          {x}
                        </span>
                      ))}
                    </div>
                    <div className="row-icons">
                      {c === "A" ? (
                        <Layers />
                      ) : c === "B" ? (
                        <Scan />
                      ) : (
                        <Smile />
                      )}
                      <Box /> <ArrowUpRight /> <Search />
                    </div>
                  </>
                ) : (
                  <>
                    <h3>{m.headline}</h3>
                    <p>{m.intro}</p>
                    <p>Tom • {m.voice}</p>
                    <p>Chamada • Ver catálogo</p>
                  </>
                )}
                <Link c={c} to="inicio" className="desk-go">
                  Abrir {m.name}
                  <ArrowRight size={18} />
                </Link>
                <Link c={c} to="revisao">
                  Revisar versão
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
type Entry = {
  revision: string;
  topic: string;
  seq: number;
  reviewer: string;
  decision: string;
  reason: string;
  comment: string;
  at: number;
};
type History = { revision: string; authorized: boolean; history: Entry[] };
function Review({ c, api, paused, onUnauthorized }: Props & { c: Concept }) {
  const [meta, M] = useState<History>(),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [ok, N] = useState("");
  const [topic, T] = useState(topics[0]),
    [decision, D] = useState(""),
    [reason, R] = useState(""),
    [comment, C] = useState("");
  const path = "design?concept=" + c;
  const read = async () => {
    M(undefined);
    E("");
    if (!api) {
      M({ revision, authorized: false, history: [] });
      return;
    }
    try {
      M((await api(path)) as History);
    } catch (e) {
      M(undefined);
      if ((e as Error).message === "401") onUnauthorized?.();
      E("Histórico indisponível. Decisões bloqueadas.");
    }
  };
  useEffect(() => {
    void read();
  }, []);
  const last = meta?.history.find(
    (x) => x.topic === topic && x.revision === revision,
  );
  const closed = last && last.decision !== decisions[0];
  const valid =
    meta?.authorized &&
    meta.revision === revision &&
    !closed &&
    !busy &&
    !paused &&
    !error;
  const d = drafts[topics.indexOf(topic) - 3];
  const route =
    ["sobre", "ajuda"][topics.indexOf(topic) - 7] ||
    d?.slug ||
    (topic === topics[2] ? "catalogo" : "inicio");
  const m = concepts[c];
  const choices = (
    title: string,
    list: string[],
    value: string,
    set: (v: string) => void,
  ) => (
    <label>
      {title}
      <select
        value={value}
        onChange={(e) => {
          set(e.target.value);
          N("");
        }}
        disabled={busy}
      >
        {title !== "Área" && <option value="">Selecione</option>}
        {list.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
  const save = async () => {
    if (!valid || !api || !decision || !reason || !comment) return;
    B(true);
    N("");
    try {
      await api(path, {
        request: crypto.randomUUID(),
        revision,
        topic,
        decision,
        reason,
        comment,
        expected: last?.seq ?? 0,
      });
      N("Revisão registrada. Nenhum efeito comercial.");
      D("");
      R("");
      C("");
      await read();
    } catch (e) {
      if ((e as Error).message === "401") onUnauthorized?.();
      E(
        "Não foi possível confirmar a gravação. Atualize o histórico antes de decidir.",
      );
    } finally {
      B(false);
    }
  };
  return (
    <div className="s-desk">
      <div className="s-kicker">
        {revision} • {m.name}
      </div>
      <h1>Revisão de design</h1>
      <p>
        A decisão vale só para a área e a versão visual escolhidas. Não autoriza
        produto, fornecedor, publicação, exportação, gasto ou venda.
      </p>
      <div className="s-check">
        <div className="s-board">
          <div className={"s-poster look-" + c}>
            <Mark c={c} />
            <Art c={c} what={d?.slug || "dupla"} />
          </div>
          <div className="s-board-content">
            <h2>{topic}</h2>
            <h3>
              {d?.name ||
                (route === "ajuda"
                  ? "Ajuda e contato"
                  : route === "catalogo"
                    ? "Catálogo"
                    : route === "sobre"
                      ? "Sobre " + m.name
                      : m.headline)}
            </h3>
            <p>
              {d?.line ||
                (route === "ajuda"
                  ? "Atendimento demonstrativo. Não há canal de envio ou coleta de dados nesta versão."
                  : route === "catalogo"
                    ? "Rascunhos de objetos • sem disponibilidade real"
                    : m.intro)}
            </p>
            <Link c={c} to={route}>
              Conferir página <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>
        <div className="s-board s-board-content">
          <h2>Registro do titular</h2>
          <p role="status">
            {!api
              ? "Prévia offline • histórico e gravação desativados."
              : !meta
                ? "Consultando autorização…"
                : meta.revision !== revision
                  ? "Versão divergente. Recarregue o painel."
                  : !meta.authorized
                    ? "Somente leitura. É preciso identificar o titular por sessão e certificado."
                    : paused
                      ? "Interrupção ativa."
                      : closed
                        ? "Área encerrada nesta versão."
                        : "Titular 01 • identidade verificada"}
          </p>
          {error && <p role="alert">{error}</p>}
          {ok && <p role="status">{ok}</p>}
          {choices("Área", topics, topic, (v) => {
            T(v);
            D("");
            R("");
            C("");
          })}
          {choices("Decisão de design", decisions, decision, D)}
          {choices("Motivo", reasons, reason, R)}
          {choices("Comentário controlado", comments, comment, C)}
          <small>
            Apenas opções predefinidas. Não são aceitos comentários livres.
          </small>
          <button
            className="desk-go"
            onClick={save}
            disabled={!valid || !decision || !reason || !comment}
          >
            {busy ? "Registrando…" : "Registrar revisão"}
          </button>
        </div>
      </div>
      <div className="s-row">
        <h2>Histórico de {m.name}</h2>
        {api && (
          <button disabled={busy} onClick={read}>
            Atualizar histórico
          </button>
        )}
      </div>
      {meta && !meta.history.length && (
        <p>
          {api
            ? "Sem revisões registradas."
            : "O histórico real não acompanha esta prévia."}
        </p>
      )}
      {meta?.history.map((x) => (
        <div className="s-source" key={x.revision + x.topic + x.seq}>
          <b>
            {x.revision} · {x.topic} · {x.decision}
          </b>
          <p>
            {x.reviewer} ·{" "}
            {new Date(x.at).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}{" "}
            BRT · {x.reason} · {x.comment}
          </p>
        </div>
      ))}
    </div>
  );
}
export default function Studio(props: Props) {
  const [hash, H] = useState(location.hash),
    main = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => H(location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const { concept: c, path, arg } = route(hash);
  const page = drafts.find((x) => x.slug === path),
    desk = path === "comparar" || path === "revisao";
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [c, path]);
  return (
    <div className={"studio look-" + c + (path === "inicio" ? " is-home" : "")}>
      <div className="studio-bar">
        {props.api ? (
          <a href="#painel" aria-label="Voltar ao painel">
            <ArrowLeft size={17} />
            <span>dropAI</span>
          </a>
        ) : (
          <b>dropAI</b>
        )}
        <div className="s-toggle">
          {letters.map((k) => (
            <a
              key={k}
              aria-label={"Conceito " + k + " " + concepts[k].name}
              aria-current={k === c && path !== "comparar" ? "true" : undefined}
              href={
                "#estudio/" +
                k +
                "/" +
                (path === "comparar" ? "inicio" : path) +
                (arg ? "/" + encodeURIComponent(arg.slice(0, 12)) : "")
              }
            >
              {k}
              <span>{concepts[k].name}</span>
            </a>
          ))}
        </div>
        <div>
          <Link c={c} to="comparar">
            <Grid2X2 size={16} />
            Comparar
          </Link>
          <Link c={c} to="revisao">
            <CheckCheck size={17} />
            Revisão
          </Link>
        </div>
      </div>
      <div
        ref={main}
        role="main"
        tabIndex={-1}
        className={desk ? "s-work" : "s-shop"}
        key={path === "catalogo" ? c + path : hash}
      >
        {desk ? (
          path === "comparar" ? (
            <Compare />
          ) : (
            <Review c={c} {...props} />
          )
        ) : (
          <>
            <Nav c={c} path={path} />
            {path === "inicio" ? (
              <Home c={c} />
            ) : path === "catalogo" ? (
              <Catalog c={c} arg={arg} />
            ) : page ? (
              <Detail c={c} d={page} />
            ) : path === "fontes" ? (
              <Sources c={c} arg={arg} />
            ) : (
              <Info c={c} help={path === "ajuda"} />
            )}
            <footer>
              <Mark c={c} />
              <Link c={c} to="sobre">
                Sobre
              </Link>
              <Link c={c} to="ajuda">
                Ajuda e políticas
              </Link>
              <Link c={c} to="inicio">
                Início
              </Link>
              <small>Ilustrações demonstrativas • coleção em estudo</small>
            </footer>
          </>
        )}
      </div>
      <div className="s-seal">
        <i /> DEMONSTRAÇÃO <span>Rascunho • sem disponibilidade real</span>
      </div>
    </div>
  );
}

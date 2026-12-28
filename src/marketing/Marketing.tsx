import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChartColumn,
  Clapperboard,
  Compass,
  Layers,
  ShieldCheck,
  Shuffle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import "../studio/typefaces";
import { Art } from "../studio/Art";
import { letters, concepts } from "../studio/model";
import {
  calendar,
  angles,
  channels,
  assetFormat,
  strategies,
  formats,
  products,
  scenes,
  version,
  experiment,
  notes,
  reasons,
  decisions,
  type Campaign,
  type Format,
} from "./plan";
import { Creative, Motif } from "./Creative";
import { audit, consulted, references } from "./audit";
import { briefs } from "./jobs";
import { Simulator, brl } from "./Simulator";
import "./marketing.css";
type Api = (path: string, b?: Record<string, unknown>) => Promise<any>;
type Access = {
  api?: Api;
  paused?: boolean;
  onUnauthorized?: () => void;
};
type Entry = {
  seq: number;
  revision: string;
  decision: string;
  at: number;
  reviewer: string;
  reason: string;
  comment: string;
};
type Meta = {
  admin: boolean;
  authorized: boolean;
  analyzed: boolean;
  revision: string;
  history: Entry[];
  states: Record<string, string>;
};
const tabs = [
  "Criação",
  "Estratégia",
  "Calendário",
  "Roteiro",
  "Teste A/B",
  "Simulador",
  "Revisão",
];
const icons = [
  Layers,
  Compass,
  CalendarDays,
  Clapperboard,
  Shuffle,
  ChartColumn,
  ShieldCheck,
];
const names = letters.map((b) => concepts[b].name);
function Pick({
  label,
  items,
  value,
  set,
  all = false,
}: {
  label: string;
  items: string[];
  value: string;
  set: (v: string) => void;
  all?: boolean;
}) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {(all ? ["", ...items] : items).map((v) => (
          <option value={v} key={v}>
            {v || "Todos"}
          </option>
        ))}
      </select>
    </label>
  );
}
function Card({ x }: { x: Campaign }) {
  return (
    <div className="m-box m-brief">
      <div>
        <small>
          {x.id} · {version} · {x.status}
        </small>
        <h3>{x.title}</h3>
        <p>{x.caption}</p>
        <p>
          <b>Hipótese de público</b> · {x.audience}
        </p>
      </div>
      <div>
        <b>
          {x.channel} / {x.format} · {x.goal}
        </b>
        <p>{x.approach}</p>
        {x.channel === "Google" && (
          <p>
            {x.format === "Pesquisa" ? "Termo hipotético" : "Título de estudo"}{" "}
            · {x.product.name}
            <br />
            {x.format === "Pesquisa"
              ? "Título · " + x.title
              : "Categoria · " + x.product.category}
          </p>
        )}
        <p>
          {x.metric} · {brl(x.budget)} por mês, verba sintética isolada.
        </p>
      </div>
      <div>
        <b>Bloqueada para veiculação</b>
        <p>{x.risk}</p>
        <p>Pendente · {x.pending}</p>
        <small>
          {x.asset} / {x.script}
        </small>
      </div>
    </div>
  );
}
function Board({ x }: { x: Campaign }) {
  const a = angles[x.idea];
  return (
    <>
      <h2>
        {a[0]} · {a[7]} s
      </h2>
      <p>
        VISION / {x.script} · Storyboard ilustrado. Sem vídeo ou áudio
        produzido.
      </p>
      <div className="m-frames">
        {scenes(x).map((s, i) => (
          <article key={i}>
            <div className={"m-frame frame-" + i + " frame-" + x.brand}>
              <Motif idea={x.idea} />
              <Art c={x.brand} what={x.product.slug} view={s.view} />
              <span>
                DEMO · Ilustração · {s.start}–{s.end} s
              </span>
            </div>
            <small>
              0{i + 1} / {s.frame}
            </small>
            <h3>{s.text}</h3>
            <p>{s.direction}</p>
            <p>
              <b>Voz</b> · {s.voice}
            </p>
            <small>{s.cut}</small>
          </article>
        ))}
      </div>
      <div className="m-box">
        <h3>Direção de produção</h3>
        <p>
          Gancho · {x.hook} Voz PT-BR{" "}
          {
            [
              "pausada, com silêncios entre as frases",
              "objetiva, com ênfase nas formas",
              "leve e curiosa, sem imitar pessoas",
            ][letters.indexOf(x.brand)]
          }
          . Som sugerido de papel em movimento, sem trilha.
        </p>
        <p>
          Estudo vertical 9∶16. Prever legendas, margens para interface,
          contraste e selo em todos os quadros. Usar apenas desenhos próprios.
          Confirmar direitos, evidências, tempo de leitura e aprovação antes de
          qualquer produção.
        </p>
      </div>
    </>
  );
}
function Review({
  x,
  meta,
  mutate,
  busy,
  access,
  refresh,
}: {
  x: Campaign;
  meta?: Meta;
  mutate: (body: Record<string, unknown>) => void;
  busy: boolean;
  access: Access;
  refresh: () => void;
}) {
  const [d, D] = useState(""),
    [r, R] = useState(""),
    [n, N] = useState("");
  const last = meta?.history.find((i) => i.revision === version);
  const closed = !!last && last.decision !== decisions[0];
  const check = audit(x, last?.decision === decisions[2]);
  const disabled =
    !access.api ||
    busy ||
    !meta?.admin ||
    access.paused ||
    meta.revision !== version;
  return (
    <>
      <h2>Revisão de rascunho</h2>
      <Card x={x} />
      <details>
        <summary>Conferir original, quadros e roteiro desta versão</summary>
        <div className="m-grid">
          {(["Carrossel", "Stories"].includes(x.format) ? [0, 1, 2] : [0]).map(
            (i) => (
              <Creative
                key={i}
                x={x}
                format={assetFormat(x.format)}
                slide={i}
              />
            ),
          )}
        </div>
        <Board x={x} />
      </details>
      <div className="m-pair">
        <div className="m-box">
          <h3>SENTINEL · {check.classification}</h3>
          <p>
            {check.claims.join(" · ") ||
              "Sem sinal nas regras de texto. A triagem não garante conformidade e não substitui revisão humana ou jurídica."}
          </p>
          <p>{x.credit}</p>
          <ul>
            {check.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <details>
            <summary>Fontes públicas · {consulted}</summary>
            {references.map(([t, desc, url]) => (
              <p key={url}>
                <b>{t}</b> · {desc}
                <br />
                {url}
              </p>
            ))}
          </details>
        </div>
        <div className="m-box">
          <h3>Titular · {version}</h3>
          <p>
            {!access.api
              ? "Prévia offline. Histórico e gravação desativados."
              : access.paused
                ? "Interrupção ativa."
                : !meta
                  ? "Histórico indisponível ou em consulta."
                  : meta.revision !== version
                    ? "Versão divergente."
                    : !meta.authorized
                      ? "Somente leitura de decisões. Requer administrador e titular identificado."
                      : closed
                        ? "Versão encerrada."
                        : !meta.analyzed
                          ? "Registre a análise local antes de decidir."
                          : "Titular 01 identificado."}
          </p>
          <Pick
            label="Decisão"
            items={["Selecione", ...decisions]}
            value={d || "Selecione"}
            set={D}
          />
          <Pick
            label="Motivo"
            items={["Selecione", ...reasons]}
            value={r || "Selecione"}
            set={R}
          />
          <Pick
            label="Comentário controlado"
            items={["Selecione", ...notes]}
            value={n || "Selecione"}
            set={N}
          />
          <button
            className="m-primary"
            disabled={
              disabled ||
              !meta?.authorized ||
              !meta.analyzed ||
              closed ||
              !decisions.includes(d) ||
              !reasons.includes(r) ||
              !notes.includes(n) ||
              (d === decisions[2] && !check.draftEligible)
            }
            onClick={() =>
              mutate({
                op: "decide",
                request: crypto.randomUUID(),
                decision: d,
                reason: r,
                comment: n,
                expected: last?.seq ?? 0,
              })
            }
          >
            Registrar decisão
          </button>
          <p>
            Vale somente para a peça e o roteiro originais desta campanha. Sem
            aprovação de produto, fornecedor, verba ou publicação.
          </p>
        </div>
      </div>
      <div className="m-row">
        <h3>Histórico desta campanha</h3>
        {access.api && (
          <button disabled={busy} onClick={refresh}>
            Atualizar histórico
          </button>
        )}
      </div>
      {meta?.history.map((e) => (
        <p key={e.revision + e.seq}>
          {e.revision} · {e.reviewer} ·{" "}
          {new Date(e.at).toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          })}{" "}
          BRT · {e.decision} · {e.reason} · {e.comment}
        </p>
      ))}
      {meta && !meta.history.length && <p>Nenhuma decisão registrada.</p>}
      <div className="m-row">
        <h3>Sete tarefas locais</h3>
        <button
          disabled={disabled || meta?.analyzed}
          onClick={() => mutate({ op: "analyze" })}
        >
          {meta?.analyzed ? "Análise registrada" : "Registrar análise local"}
        </button>
      </div>
      <p>
        Prévia determinística · sem chamadas externas. A gravação no painel usa
        tarefas e memória da equipe.
      </p>
      {briefs(x).map((a) => (
        <details key={a.actor}>
          <summary>
            {a.actor} · {a.answer}
          </summary>
          <pre>{JSON.stringify(a.output, null, 2)}</pre>
        </details>
      ))}
    </>
  );
}
export default function Marketing(access: Access) {
  const [tab, T] = useState(0),
    [x, X] = useState(calendar[0]),
    [format, F] = useState<Format>("Feed"),
    [slide, L] = useState(0);
  const [brand, B] = useState(names[0]),
    [channel, C] = useState(""),
    [product, P] = useState(""),
    [kind, K] = useState(""),
    [goal, G] = useState(""),
    [page, Q] = useState(0);
  const [meta, M] = useState<Meta>(),
    [busy, Y] = useState(false),
    [error, E] = useState(""),
    [notice, U] = useState("");
  const area = useRef<HTMLDivElement>(null),
    seq = useRef(0);
  const api = access.api;
  const refresh = async (body?: Record<string, unknown>) => {
    const id = ++seq.current;
    M(undefined);
    E("");
    U("");
    if (!api) return;
    Y(true);
    const path = "marketing?campaign=" + x.id;
    try {
      if (body) await api(path, { ...body, revision: version });
      const data = await api(path);
      if (id === seq.current) {
        M(data);
        if (body) U("Registro local confirmado. Nenhuma publicação.");
      }
    } catch (e) {
      if ((e as Error).message === "401") access.onUnauthorized?.();
      if (id === seq.current)
        E(
          "Falha ao conferir o histórico. Gravação bloqueada. Atualize antes de continuar.",
        );
    } finally {
      if (id === seq.current) Y(false);
    }
  };
  useEffect(() => {
    void refresh();
    return () => {
      seq.current++;
    };
  }, [x.id]);
  const pick = (y: Campaign, dest = 0) => {
    if (y.id !== x.id) {
      M(undefined);
      X(y);
    }
    F(assetFormat(y.format));
    L(0);
    T(dest);
  };
  useEffect(() => {
    window.scrollTo(0, 0);
    area.current?.focus({ preventScroll: true });
  }, [tab, x.id]);
  const filter = (set: (s: string) => void) => (v: string) => {
    set(v);
    Q(0);
  };
  const list = calendar.filter(
    (y) =>
      (!brand || concepts[y.brand].name === brand) &&
      (!channel || channel === y.channel) &&
      (!product || product === y.product.name) &&
      (!kind || kind === y.format) &&
      (!goal || goal === y.goal),
  );
  const distinct = (i: number) =>
    Array.from(new Set(channels.map((a) => a[i])));
  const ab = experiment(x);
  const byBrand = letters.map((_, i) => calendar[i * 30 + x.day - 1]);
  const options = products.map((p) => p.name);
  const selectIdea = (idea: number) => {
    const choice = calendar.find(
      (y) => y.idea === idea && y.brand === x.brand,
    )!;
    if (choice.id !== x.id) {
      M(undefined);
      X(choice);
    }
    L(0);
  };
  return (
    <div className="mk">
      <div className="m-top">
        <div>
          <b>{api ? <a href="#painel">← dropAI</a> : "dropAI"}</b>
          <span>Estúdio de marketing</span>
        </div>
        <strong>DEMO · Sem veiculação</strong>
      </div>
      <nav aria-label="Marketing">
        {tabs.map((n, i) => {
          const I = icons[i];
          return (
            <button key={n} aria-pressed={i === tab} onClick={() => T(i)}>
              <I size={17} />
              {n}
            </button>
          );
        })}
      </nav>
      <div role="main" tabIndex={-1} ref={area} className="m-area">
        <div className="m-row">
          <div>
            <small>
              008A.1 &nbsp; / &nbsp;{" "}
              {
                [
                  "PIXEL",
                  "ORION",
                  "ORION",
                  "VISION",
                  "ORION",
                  "APOLLO",
                  "SENTINEL",
                ][tab]
              }
            </small>
            <h1>
              {
                [
                  "Direções criativas",
                  "Estratégias de marca",
                  "Calendário editorial",
                  "Roteiro e storyboard",
                  "Experimento A/B",
                  "Cenários financeiros",
                  "Controle editorial",
                ][tab]
              }
            </h1>
          </div>
          {tab !== 2 && (
            <Pick
              label="Campanha em foco"
              items={calendar.map(
                (y) => y.id + " · " + concepts[y.brand].name + " · " + y.format,
              )}
              value={x.id + " · " + concepts[x.brand].name + " · " + x.format}
              set={(s) =>
                pick(
                  calendar.find((y) => s.startsWith(y.id))!,
                  tab,
                )
              }
            />
          )}
        </div>
        <p className="m-context">
          Hipóteses de comunicação · Produtos sem validação · Rascunhos sem
          oferta ou coleta de dados
        </p>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {tab === 0 && (
          <>
            <div className="m-toolbar">
              <Pick
                label="Produto"
                items={options}
                value={x.product.name}
                set={(s) => selectIdea(options.indexOf(s) * 3)}
              />
              <Pick
                label="Conceito"
                items={angles
                  .slice(x.idea - (x.idea % 3), x.idea - (x.idea % 3) + 3)
                  .map((a) => a[0])}
                value={angles[x.idea][0]}
                set={(s) => selectIdea(angles.findIndex((a) => a[0] === s))}
              />
              <div className="m-options">
                {formats.map((f) => (
                  <button
                    key={f}
                    aria-pressed={format === f}
                    onClick={() => {
                      F(f);
                      L(0);
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            {["Carrossel", "Story"].includes(format) && (
              <div className="m-options">
                {[0, 1, 2].map((i) => (
                  <button
                    key={i}
                    aria-pressed={slide === i}
                    onClick={() => L(i)}
                  >
                    Quadro {i + 1}
                  </button>
                ))}
              </div>
            )}
            <div
              className={
                "m-grid m-posters" + (format === "Banner" ? " m-banners" : "")
              }
            >
              {byBrand.map((y) => (
                <article key={y.id}>
                  <Creative format={format} x={y} slide={slide} />
                  <div className="m-row">
                    <b>{concepts[y.brand].name}</b>
                    <small>{y.asset}</small>
                  </div>
                  <p>{y.caption}</p>
                  <button onClick={() => pick(y, 3)}>
                    Ver roteiro <ArrowRight size={17} />
                  </button>
                </article>
              ))}
            </div>
            <p>
              Comparação de formatos. A revisão vale para o original em{" "}
              {assetFormat(x.format)}. {x.credit}. Não são fotografias.
            </p>
            <Card x={x} />
            <div className="m-row">
              <button onClick={() => T(4)}>Comparar títulos</button>
              <button className="m-primary" onClick={() => T(6)}>
                Conferir revisão
              </button>
            </div>
          </>
        )}
        {tab === 1 && (
          <>
            <h2>Três hipóteses, sem escolha final</h2>
            <div className="m-grid">
              {letters.map((b) => (
                <article className="m-box" key={b}>
                  <small>{concepts[b].name}</small>
                  <h3>{strategies[b][0]}</h3>
                  {[
                    concepts[b].audience,
                    ...strategies[b].slice(1),
                    byBrand[letters.indexOf(b)].caption,
                  ].map((v, i) => (
                    <p key={v}>
                      <b>
                        {
                          [
                            "Persona",
                            "Problema",
                            "Motivo",
                            "Objeção",
                            "Direção",
                            "Mensagem",
                          ][i]
                        }
                      </b>{" "}
                      · {v}
                    </p>
                  ))}
                </article>
              ))}
            </div>
            <h2>Plano por canal</h2>
            {channels.map(([c, f, g, s, m]) => (
              <div className="m-row m-channel" key={f}>
                <b>
                  {c} / {f}
                </b>
                <span>{s}</span>
                <small>
                  {g} · {m}
                </small>
              </div>
            ))}
          </>
        )}
        {tab === 2 && (
          <>
            <div className="m-fields">
              {[
                ["Marca", names, brand, B],
                ["Canal", distinct(0), channel, C],
                ["Produto", options, product, P],
                ["Formato", distinct(1), kind, K],
                ["Objetivo", distinct(2), goal, G],
              ].map(([label, items, v, set]) => (
                <Pick
                  key={String(label)}
                  label={String(label)}
                  items={items as string[]}
                  value={v as string}
                  set={filter(set as (s: string) => void)}
                  all
                />
              ))}
            </div>
            <div className="m-row">
              <p role="status">
                {list.length} de 90 rascunhos · dias relativos, sem agendamento
              </p>
              <button
                onClick={() => {
                  B("");
                  P("");
                  G("");
                  C("");
                  K("");
                  Q(0);
                }}
              >
                Limpar filtros
              </button>
            </div>
            {!list.length && <p>Nenhum rascunho com esses filtros.</p>}
            <div className="m-grid m-days">
              {list.slice(page * 9, page * 9 + 9).map((y) => (
                <article key={y.id} className="m-box">
                  <small>
                    {concepts[y.brand].name} / Dia {y.day} · {y.id}
                  </small>
                  <h3>{y.title}</h3>
                  <p>
                    {y.channel} · {y.format} · {y.goal}
                    <br />
                    {y.product.name} / {y.cta}
                  </p>
                  <small>
                    Rascunho ·{" "}
                    {meta?.states[y.id] ||
                      (meta ? "Pendente" : "Revisão indisponível")}
                  </small>
                  <div className="m-row">
                    <button onClick={() => pick(y)}>Arte</button>
                    <button onClick={() => pick(y, 3)}>Roteiro</button>
                    <button onClick={() => pick(y, 6)}>Revisar</button>
                  </div>
                </article>
              ))}
            </div>
            {list.length > 0 && (
              <div className="m-row">
                <button disabled={!page} onClick={() => Q(page - 1)}>
                  <ChevronLeft />
                  Anterior
                </button>
                {page + 1} / {Math.ceil(list.length / 9)}
                <button
                  disabled={(page + 1) * 9 >= list.length}
                  onClick={() => Q(page + 1)}
                >
                  Próxima
                  <ChevronRight />
                </button>
              </div>
            )}
          </>
        )}
        {tab === 3 && (
          <>
            <Board x={x} />
            <Card x={x} />
          </>
        )}
        {tab === 4 && (
          <>
            <p>
              {ab.variable} · {ab.hypothesis} {ab.constant}
            </p>
            <div className="m-pair m-ab">
              {[ab.a, ab.b].map((v, i) => (
                <article key={i}>
                  <h3>
                    {i ? "B" : "A"} · {v}
                  </h3>
                  <Creative
                    x={x}
                    format={assetFormat(x.format)}
                    alt={i === 1}
                  />
                </article>
              ))}
            </div>
            <div className="m-box">
              <b>{ab.metric}</b>
              <p>{ab.rule}</p>
              <b>Sem observações · nenhum vencedor</b>
            </div>
          </>
        )}
        {tab === 5 && <Simulator key={x.id} initial={x.budget} />}
        {tab === 6 && (
          <Review
            key={x.id}
            x={x}
            meta={meta}
            busy={busy}
            mutate={refresh}
            refresh={() => void refresh()}
            access={access}
          />
        )}
      </div>
      <div className="m-foot">
        DEMO · Dados sintéticos · Sem publicação ou verba real
      </div>
    </div>
  );
}

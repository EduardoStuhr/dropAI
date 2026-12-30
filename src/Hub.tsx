import { OfficialResearch } from "./agents/OfficialResearch";
import { Connect, Composer, Step } from "./agents/Control";
import { Cable, GraduationCap } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  ArrowUpRight,
  MessagesSquare,
  CalendarClock,
  ShieldCheck,
  Layers,
  BookOpen,
  Wallet,
} from "lucide-react";
import type { Row } from "./core";
import { profiles, webActors } from "./team";
import { models } from "./provider";
const Academy = lazy(() => import("./academy/Academy"));
const views = [
  "Equipe e chat",
  "Tarefas",
  "Memória",
  "Agenda",
  "Consumo",
  "Relatórios",
  "Conectividade",
  "Academia",
];
const icons = [
  MessagesSquare,
  Layers,
  BookOpen,
  CalendarClock,
  Wallet,
  ShieldCheck,
  Cable,
  GraduationCap,
];
const when = (n: number) =>
  n
    ? new Date(n).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const usd = (n: number) => "US$ " + (n / 1e6).toFixed(6);
const sum = (list: Row[], key: string) => list.reduce((s, x) => s + x[key], 0);
export const show = (s: string) => {
  const r = JSON.parse(s);
  const reviewed =
    r.analysis?.version === "11.9" && Array.isArray(r.analysis.checks);
  return (
    <div className="delivery">
      <small>
        {r.origin} · {when(r.observedAt)} • análise para revisão humana
      </small>
      {reviewed && (
        <strong>
          {r.items?.[0]?.styleDraft ||
          ["PIXEL", "VISION", "ORION"].includes(r.skill?.actor)
            ? "Conceito privado"
            : "Síntese da leitura"}
        </strong>
      )}
      <div>{r.answer}</div>
      {r.items?.some((x: Row) => x.references) && (
        <small>
          Registro histórico da consulta. Validade e revogação atuais em Mercado
          e Fornecedores.
        </small>
      )}
      {r.verdict && (
        <small>Classificação · {r.verdict.replace("_", " ")}</small>
      )}
      {reviewed && (
        <section className="grounded" aria-label="Análise operacional">
          <strong>Evidência disponível</strong>
          <p>{r.analysis.scope}</p>
          {r.items?.[0]?.market && (
            <small>
              Revisão da referência · {when(r.items[0].market.reviewedAt)} ·
              validade registrada até {when(r.items[0].market.expires)}
            </small>
          )}
          {r.items?.[0]?.tool === "catalog" &&
            r.items[0].origin === "sincronizado" && (
              <p>
                Produtos {r.items[0].products ?? "N/D"} · Variantes{" "}
                {r.items[0].variants ?? "N/D"} · Níveis{" "}
                {r.items[0].levels ?? "N/D"} · Locais{" "}
                {r.items[0].locations ?? "N/D"}
              </p>
            )}
          <small>
            Regra determinística · Dados da leitura na data da tarefa. Nenhuma
            autorização comercial.
          </small>
          <h4>Verificações sugeridas · revisão humana</h4>
          <small>
            A ordem começa pela prioridade sugerida. Responsáveis propostos, sem
            delegação.
          </small>
          {r.analysis.coverage && <p role="note">{r.analysis.coverage}</p>}
          <ol>
            {r.analysis.checks.map((x: Row) => (
              <li key={x.topic}>
                <strong>
                  {x.title} · {x.owner}
                </strong>
                <p>
                  <b>Lacuna</b> · {x.gap}
                </p>
                <p>
                  <b>Limite</b> · {x.limit}
                </p>
                <p className="suggestion">
                  <b>Recomendação</b> · {x.next}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      {r.provenance && (
        <details>
          <summary>Procedência e limites</summary>
          <p>
            {r.provenance.purpose} • {r.provenance.analysis.origin}
          </p>
          <small>
            Base • {r.provenance.base.origin} ·{" "}
            {r.provenance.base.observedAt || "sem data confirmada"}
          </small>
          <small>Retrato Shopify • {r.provenance.shop.origin}</small>
          <p>
            {r.provenance.shop.limitation} {r.provenance.restriction}
          </p>
          {r.provenance.connectors.map((c: Row) => (
            <small key={c.source}>
              {c.source} · {c.origin} · {c.limitation}
            </small>
          ))}
        </details>
      )}
      {r.research?.version === 1 && (
        <section className="grounded" aria-label="Observações públicas">
          <h4>
            Observações públicas · {r.research.observations.length} no lote
            {r.research.audit && (
              <small>
                {" "}
                · {r.research.audit.received - r.research.audit.accepted}{" "}
                descartadas · motivos na rodada
              </small>
            )}
          </h4>
          <p>
            Citações atribuídas pelo modelo, ainda não verificadas
            individualmente. Nenhuma aprovação comercial.
          </p>
          <ol>
            {r.research.observations.map((x: Row, i: number) => (
              <li key={i}>
                <b>
                  {x.name} · {x.supplier}
                </b>
                <p>
                  SKU: {x.sku || "N/D"} · Origem: {x.origin} · Disponibilidade:{" "}
                  {x.availability}
                </p>
                <p>
                  Preço anunciado ({x.priceKind}):{" "}
                  {x.priceCents == null
                    ? "N/D"
                    : (x.priceCents / 100).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                </p>
                <p>Trecho atribuído: {x.evidence}</p>
                <small>
                  Consulta: {when(x.observedAt)} · Demanda, quantidade e
                  reserva: N/D.
                </small>
                {x.sourceUrls.map((u: string) => (
                  <p key={u}>
                    <a href={u} rel="noreferrer" target="_blank">
                      Citação ↗ {u}
                    </a>
                  </p>
                ))}
              </li>
            ))}
          </ol>
        </section>
      )}
      {r.routing && (
        <section className="grounded">
          <b>Revisão local histórica · lote {r.reviewOf.slice(0, 8)}</b>
          <p>
            Conferir novamente a ficha antes de usar. Validade original até{" "}
            {when(r.until)}.
          </p>
          {r.reusedApollo && (
            <p>
              Revisão APOLLO {r.reusedApollo.slice(0, 8)} reaproveitada · margem
              N/D.
            </p>
          )}
          {r.routing.map((v: Row) => (
            <p key={v.line}>
              Observação aceita {v.line} · {v.actor} · {v.check}
            </p>
          ))}
        </section>
      )}
      {r.apolloResearch && (
        <section className="grounded" aria-label="Revisão APOLLO">
          <h4>APOLLO · lacunas financeiras sem chamada externa</h4>
          {r.apolloResearch.map((x: Row, i: number) => (
            <p key={i}>
              {x.name} · margem N/D. Faltam: {x.missing.join(", ")}.
            </p>
          ))}
        </section>
      )}
      {r.referência && <p>{r.referência}</p>}
      {r.sources?.map(
        (x: Row, i: number) =>
          x.url && (
            <p key={i}>
              <a href={x.url} target="_blank" rel="noreferrer">
                {new URL(x.url).hostname} ↗
              </a>{" "}
              • {x.date || when(x.at)} • {x.confidence}
              <br />
              {x.finding}
              <br />
              {x.limit}
            </p>
          ),
      )}
      <details>
        <summary>Dados locais e evidências</summary>
        <pre>
          {JSON.stringify({ dados: r.items, fontes: r.sources }, null, 2)}
        </pre>
      </details>
    </div>
  );
};
export function Hub({ api, read, refresh, fail, control, nav }: Row) {
  const [s, S] = useState<Row>(),
    [a, A] = useState("NEXUS"),
    [tab, T] = useState(0),
    [busy, B] = useState(false),
    [inflight, flight] = useState(""),
    [msg, M] = useState(""),
    [text, X] = useState(""),
    [mode, Y] = useState("Local"),
    [flow, F] = useState(false),
    [priority, P] = useState(2),
    [before, D] = useState(0),
    [error, E] = useState("");
  const load = () =>
    api(
      "engine?actor=" +
        (tab === 0 ? a : "") +
        (before ? "&before=" + before : ""),
    );
  useEffect(() => {
    let active = true;
    const reload = () =>
      load()
        .then((x: Row) => {
          if (active) S(x);
        })
        .catch(fail);
    reload();
    const t = setInterval(reload, 30000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [a, tab, before, control]);
  async function act(op: string, body: Row = {}) {
    B(true);
    if (op === "execute") flight(body.id);
    E("");
    M("");
    try {
      const r = await api("engine", { op, ...body });
      if (op === "stage") {
        X("");
        D(0);
      }
      if (op === "distribute") {
        D(0);
        T(1);
      }
      if (op === "create") {
        X("");
        if (mode === "Local") await api("engine", { op: "tick" });
      }
      if (op === "revoke") {
        location.reload();
        return;
      }
      await refresh();
      if (op === "distribute") S(await api("engine"));
      else if (op !== "create" || !before) S(await load());
      M(
        op === "stage"
          ? "Tarefa registrada. Revise a etapa antes de executar."
          : op === "probeCJ" && r.value?.cached
            ? "Referência recuperada do cache."
            : op === "tick" && !r.processed
              ? "Nenhuma tarefa pronta"
              : op === "create"
                ? "Solicitação registrada. Acompanhe em Tarefas."
                : "Alteração registrada",
      );
    } catch (e) {
      S(await load().catch(() => s));
      E((e as Error).message);
      if ((e as Error).message === "401") fail(e);
    } finally {
      B(false);
      flight("");
    }
  }
  if (!s) return <section>Consultando fila e memória…</section>;
  if (s.official)
    return (
      <OfficialResearch
        data={s}
        locked={busy || read}
        act={act}
        message={error || msg}
        pause={async () => {
          try {
            if (
              s.control.paused &&
              !confirm("Retomar somente a pesquisa manual autorizada?")
            )
              return;
            await api("control", { key: "paused", value: !s.control.paused });
            await refresh();
            S(await load());
          } catch (x) {
            E((x as Error).message);
          }
        }}
      />
    );
  const { ops, config, usage, tasks, limits: l, latest } = s,
    o = ops.find((i: Row) => i.name === a),
    p = profiles[a],
    today = usage.filter((x: Row) => x.day === s.today),
    personal = usage.filter((x: Row) => x.actor === a),
    off = busy || read;
  const action = (op: string, label: string, id: string) => (
    <button disabled={off} onClick={() => act(op, { id })}>
      {label}
    </button>
  );
  const entries = tasks
    .filter((t: Row) => tab !== 0 || t.actor === a)
    .map((t: Row) => (
      <div className="entry" key={t.id}>
        <div className="line">
          <b>
            {t.actor} · {t.kind}
          </b>
          <small>
            {when(t.created)} · {t.mode} · {t.state}
          </small>
        </div>
        <p>{t.goal}</p>
        {t.error && <p className="neg">{t.error}</p>}
        {t.result && show(t.result)}
        <details>
          <summary>Rastrear tarefa</summary>
          <small>
            {t.id} · solicitante {t.sender} · prioridade {t.priority} · prazo{" "}
            {when(t.deadline)} · tentativas {t.attempts}
            <br />
            Dependências {JSON.parse(t.parents).join(", ") || "—"}
            <br />
            {t.model &&
              !["Assistida", "Proposta", "Pesquisa", "Sonda"].includes(
                t.mode,
              ) &&
              [
                t.model,
                t.inputs + " entrada",
                t.outputs + " saída",
                usd(t.charge ?? t.reserved),
                t.status,
              ].join(" • ")}
          </small>
        </details>
        {t.archived ? (
          <small>Somente auditoria · contexto e ações indisponíveis</small>
        ) : s.connectivity &&
          ["Assistida", "Proposta", "Sonda", "Pesquisa"].includes(t.mode) ? (
          <Step s={s} t={t} act={act} off={off} />
        ) : (
          <div className="row">
            {["Na fila", "Pendente"].includes(t.state) &&
              action("pause", "Pausar", t.id)}
            {t.state === "Pausada" && action("resume", "Retomar tarefa", t.id)}
            {t.state === "Aguardando integração" &&
              action("retry", "Reavaliar", t.id)}
            {t.state === "Aguardando aprovação" && (
              <>
                {action("approve", "Aprovar análise", t.id)}
                {action("deny", "Recusar", t.id)}
              </>
            )}
            {!["Concluída", "Cancelada", "Falhou", "Em execução"].includes(
              t.state,
            ) && action("cancel", "Cancelar", t.id)}
          </div>
        )}
      </div>
    ));
  const more = (
    <div className="row">
      {tasks.length === 40 && (
        <button onClick={() => D(tasks.at(-1).seq)}>Anteriores</button>
      )}
      {!!before && <button onClick={() => D(0)}>Recentes</button>}
    </div>
  );
  const picker = (
    <select
      aria-label="Selecionar agente"
      value={a}
      onChange={(e) => {
        A(e.target.value);
        X("");
        F(false);
        Y("Local");
      }}
    >
      {ops.map((v: Row) => (
        <option key={v.name}>{v.name}</option>
      ))}
    </select>
  );
  const fields = (keys: string[], labels: string[], v: Row) =>
    keys.map((k, i) => (
      <label key={k}>
        {labels[i]}
        <input
          type="number"
          required
          name={k}
          min="0"
          step={k === "calls" ? 1 : 0.000001}
          defaultValue={v[k] / (k === "calls" ? 1 : 1e6)}
        />
      </label>
    ));
  return (
    <div className="hub">
      {s.connectivity?.origin === "Fixture interceptada" && (
        <div className="ac-demo">
          Ensaio local · identidade, crédito e respostas sintéticos · sem rede
          externa
        </div>
      )}
      {inflight && (
        <div className="line" role="status">
          Em execução · interromper impede a próxima rodada. Uma chamada já
          enviada pode gerar custo.
          <button
            onClick={async () => {
              try {
                await api("engine", { op: "abort", id: inflight });
                flight("");
              } catch (e) {
                E((e as Error).message);
              }
            }}
          >
            Interromper etapa
          </button>
        </div>
      )}
      <div className="line">
        <div className="row">
          {views.map((v, i) => {
            const Icon = icons[i];
            return (
              <button
                key={v}
                className={i === tab ? "active" : ""}
                disabled={busy}
                onClick={() => {
                  D(0);
                  T(i);
                  M("");
                  E("");
                }}
              >
                <Icon size={15} />
                {v}
              </button>
            );
          })}
        </div>
        {!read && (tab !== 7 || !control.paused) && (
          <button
            className={control.paused ? "" : "neg"}
            onClick={async () => {
              if (
                control.paused &&
                !confirm(
                  "Retomar a fila? Etapas canceladas não serão repetidas.",
                )
              )
                return;
              try {
                await api("control", { key: "paused", value: !control.paused });
                await refresh();
                S(await load());
              } catch (e) {
                E((e as Error).message);
              }
            }}
          >
            {control.paused ? "Retomar fila" : "Pausa de emergência"}
          </button>
        )}
        {tab !== 7 && (
          <button disabled={off || control.paused} onClick={() => act("tick")}>
            Processar próxima <ArrowUpRight size={15} />
          </button>
        )}
      </div>
      <div className="signal">
        <span>
          OpenAI ·{" "}
          {s.connectivity
            ? s.connectivity.ai.ready
              ? "Configuração habilitada"
              : s.connectivity.ai.present
                ? "Binding presente • bloqueado"
                : "Binding ausente"
            : s.diagnosis}
        </span>
        <span>Hoje · {sum(today, "calls")} chamadas</span>
        <span>
          {usd(sum(today, "amount"))} de {usd(config.daily)}
        </span>
        <span>
          Agenda {control.scheduled ? "habilitada" : "desligada"} · Brasília
        </span>
      </div>
      {(error || busy || msg) && (
        <div className={"notice " + (error ? "neg" : "")} role="status">
          {busy ? "Salvando…" : error || msg}
        </div>
      )}
      {tab === 7 && (
        <Suspense fallback={<section>Carregando academia…</section>}>
          <Academy tasks={tasks} initial={a} />
        </Suspense>
      )}
      {tab === 6 && s.connectivity && (
        <Connect
          s={s}
          act={act}
          off={off}
          open={() => {
            A("NEXUS");
            T(0);
            D(0);
            Y("Sonda");
            X("");
            F(false);
          }}
        />
      )}
      {tab === 0 && (
        <>
          <div className="roster">
            {ops.map((v: Row, i: number) => (
              <button
                className={v.name === a ? "active" : ""}
                key={v.name}
                disabled={busy}
                onClick={() => {
                  A(v.name);
                  D(0);
                  F(false);
                  Y("Local");
                  X("");
                  M("");
                }}
              >
                <span>
                  {String(i + 1).padStart(2, "0")} / {profiles[v.name][0]}
                </span>
                <strong>{v.name}</strong>
                <small>
                  {!v.enabled ? "Desativado" : v.current || "Sem atividade"}
                </small>
              </button>
            ))}
          </div>
          <div className="split">
            <section>
              <div className="line">
                <h2>Conversa com {a}</h2>
                <small>{o.model || l.defaultModel}</small>
              </div>
              <p>{p[1]}</p>
              {s.connectivity && (
                <label>
                  Modo de análise
                  <select
                    aria-label="Modo de análise"
                    value={mode}
                    onChange={(e) => {
                      Y(e.target.value);
                      F(false);
                      X("");
                    }}
                  >
                    <option value="Local">Regras locais</option>
                    <option value="Assistida">
                      Responses • leitura com ferramenta
                    </option>
                    {a === "NEXUS" && (
                      <>
                        <option value="Proposta">NEXUS • propor plano</option>
                        <option value="Sonda">Luna • teste de texto</option>
                      </>
                    )}
                    {webActors.includes(a) && (
                      <option value="Pesquisa">Pesquisa pública • web</option>
                    )}
                  </select>
                </label>
              )}
              {mode !== "Local" && s.connectivity ? (
                <Composer
                  key={a + mode}
                  actor={a}
                  s={s}
                  mode={mode}
                  goal={text}
                  setGoal={X}
                  act={act}
                  off={off}
                />
              ) : (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      D(0);
                      act("create", {
                        actor: a,
                        id: crypto.randomUUID(),
                        goal: text,
                        flow,
                        mode,
                        priority,
                      });
                    }}
                  >
                    <textarea
                      aria-label="Mensagem"
                      maxLength={320}
                      required
                      placeholder="Descreva o objetivo sem segredos ou dados pessoais."
                      value={text}
                      onChange={(e) => X(e.target.value)}
                    />
                    <div className="row">
                      <select
                        aria-label="Prioridade"
                        value={priority}
                        onChange={(e) => P(+e.target.value)}
                      >
                        {["Baixa", "Normal", "Alta"].map((v, i) => (
                          <option key={v} value={i + 1}>
                            {v}
                          </option>
                        ))}
                      </select>
                      {a === "NEXUS" && (
                        <label className="row">
                          <input
                            type="checkbox"
                            checked={flow}
                            onChange={(e) => {
                              F(e.target.checked);
                              Y("Local");
                            }}
                          />
                          Fluxo de 7 etapas
                        </label>
                      )}
                      <button
                        className="primary"
                        disabled={
                          !o.enabled || control.paused || off || !text.trim()
                        }
                      >
                        Criar tarefa
                      </button>
                    </div>
                  </form>
                  <p>
                    {mode === "Local"
                      ? "Verificação local de disponibilidade das fontes. Sem pesquisa ou consulta externa."
                      : "Envia contexto selecionado ao provedor quando autorizado. Sem integração, a tarefa aguarda liberação."}
                  </p>
                </>
              )}
              {entries.length ? (
                entries
              ) : (
                <small>Sem mensagens neste histórico.</small>
              )}
              {more}
            </section>
            <section>
              <h2>Perfil operacional</h2>
              <dl>
                {Object.entries({
                  Departamento: p[0],
                  "Objetivo em execução": o.objective || "—",
                  Acesso: "Leitura e rascunhos",
                  Dados: p[2].join(", "),
                  "Pesquisa web": webActors.includes(a)
                    ? l.search
                      ? "Requer validação dos limites"
                      : "Desabilitada"
                    : "Sem permissão",
                  "Última atividade": when(o.last),
                  "Próximo horário": when(
                    s.upcoming.find((v: Row) => v.actor === a)?.due,
                  ),
                  "Teto diário": usd(o.cap),
                  "Consumo mensal": usd(sum(personal, "amount")),
                  "Chamadas no mês": sum(personal, "calls"),
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {s.connectivity && (
                <>
                  <h2>Leituras permitidas</h2>
                  {s.connectivity.grants[a].map((k: string) => (
                    <p key={k}>{s.connectivity.descriptions[k]}</p>
                  ))}
                  <button onClick={() => T(6)}>Ver conectividade</button>{" "}
                </>
              )}
              <button onClick={() => T(3)}>Ajustar perfil</button>
            </section>
          </div>
        </>
      )}
      {tab === 1 && (
        <div className="split">
          <section>
            <h2>Fila e histórico</h2>
            <p>
              Prioridades maiores passam primeiro. Dependências aguardam
              conclusão.
            </p>
            {entries.length ? entries : "Fila vazia"}
            {more}
          </section>
          <section>
            <h2>Linha do tempo</h2>
            {s.timeline.map((v: Row) => (
              <div className="entry" key={v.id}>
                <small>
                  {when(v.at)} · {v.kind}
                </small>
                {v.sender} → {v.actor}
                <small>
                  {v.state} {v.reason}
                </small>
              </div>
            ))}
          </section>
        </div>
      )}
      {tab === 2 && (
        <section>
          <h2>Memória e feedback</h2>
          <p>
            Somente registros técnicos de tarefas. Notas anteriores e estudos
            sem validação ficam fora do contexto.
          </p>
          {!s.realOnly && (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                act("remember", { actor: f.get("agent"), body: f.get("body") });
              }}
            >
              <select name="agent">
                <option value="*">Compartilhada</option>
                {ops.map((x: Row) => (
                  <option key={x.name}>{x.name}</option>
                ))}
              </select>
              <input
                name="body"
                required
                maxLength={1000}
                placeholder="Objetivo ou decisão"
              />
              <button disabled={off}>Registrar</button>
            </form>
          )}
          {!s.mem.length && <p>Nenhum registro técnico disponível.</p>}
          {s.mem.map((m: Row) => (
            <div className="entry" key={m.id}>
              <b>
                {m.actor === "*" ? "Equipe" : m.actor} · {m.confidence}
              </b>
              <p>{m.body}</p>
              <small>
                {m.source} · {when(m.created)} até {when(m.expires)}
              </small>
            </div>
          ))}
        </section>
      )}
      {tab === 3 && (
        <div className="cards">
          <section>
            <div className="line">
              <h2>Configurar agente</h2>
              {picker}
            </div>
            <p>
              Horários de Brasília. Mudanças valem para a próxima geração da
              agenda. Desativar bloqueia novas execuções.
            </p>
            <form
              className="editor"
              key={a}
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                act("operator", {
                  ...f,
                  enabled: !!f.enabled,
                  actor: a,
                  frequency: Number(f.frequency),
                });
              }}
            >
              <label className="row">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={!!o.enabled}
                />
                Agente habilitado
              </label>
              <label>
                Modelo
                <select name="model" defaultValue={o.model}>
                  <option value="">Padrão · {l.defaultModel}</option>
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                Horário HH:mm{" "}
                {a === "NEXUS" ? " · separe dois com vírgula" : ""}
                <input name="times" defaultValue={o.times} />
              </label>
              <label>
                Intervalo em dias
                <input
                  name="frequency"
                  type="number"
                  min="1"
                  max="30"
                  defaultValue={o.frequency}
                />
              </label>
              {fields(["cap"], ["Limite diário em USD"], o)}
              <button disabled={off}>Salvar perfil</button>
            </form>
          </section>
          <section>
            <h2>Rotina de análise</h2>
            <p>
              A agenda configurada processa a fila local. Chamadas assistidas
              exigem confirmação manual. Horários simultâneos ficam na mesma
              etapa.
            </p>
            {ops.map((x: Row) => (
              <div className="entry line" key={x.name}>
                {x.name}
                <small>
                  {x.enabled ? x.times || "Manual" : "Desativado"} ·{" "}
                  {x.frequency} d
                </small>
              </div>
            ))}
            <button onClick={() => nav(11)}>Abrir automações</button>
          </section>
        </div>
      )}
      {tab === 4 && (
        <>
          <div className="cards">
            <section>
              <h2>Consumo mensal</h2>
              <p>{s.today} · inclui reservas em aberto</p>
              <dl>
                {Object.entries({
                  Entradas: sum(usage, "inputs"),
                  Saídas: sum(usage, "outputs"),
                  Chamadas: sum(usage, "calls"),
                  Mês: usd(sum(usage, "amount")),
                  "Restante do teto interno": usd(
                    Math.max(0, config.monthly - sum(usage, "amount")),
                  ),
                  Conversão: l.fx
                    ? "R$ " + (sum(usage, "brl") / 1e6).toFixed(4)
                    : "Câmbio pendente",
                  "Última tentativa": when(latest?.created),
                  "Modelo padrão": l.defaultModel,
                  "Limite de saída": l.output,
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {ops.map((x: Row) => (
                <div key={x.name} className="line">
                  {x.name}
                  <small>
                    {usd(
                      sum(
                        usage.filter((u: Row) => u.actor === x.name),
                        "amount",
                      ),
                    )}
                  </small>
                </div>
              ))}
            </section>
            <section>
              <h2>Limites de IA</h2>
              <p>
                Servidor · {usd(l.daily)}/dia · {usd(l.monthly)}/mês · {l.calls}{" "}
                chamadas/dia. Exige também um limite individual em Agenda.
              </p>
              <form
                className="editor"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  act("budget", { ...f, calls: Number(f.calls) });
                }}
              >
                {fields(
                  ["daily", "monthly", "calls"],
                  ["Dia em USD", "Mês em USD", "Chamadas por dia"],
                  config,
                )}
                <button disabled={off}>Salvar limites</button>
              </form>
              <p>
                Para trocar o acesso administrativo, atualize ADMIN_HASH nos
                segredos da Cloudflare.
              </p>
              <button
                className="stop"
                disabled={off}
                onClick={() =>
                  confirm("Encerrar todas as sessões, inclusive esta?") &&
                  act("revoke")
                }
              >
                Revogar sessões
              </button>
            </section>
          </div>
          <section>
            <h2>Últimas reservas e chamadas</h2>
            <details>
              <summary>Histórico diário por agente</summary>
              {usage.map((v: Row) => (
                <div className="line" key={v.actor + v.day}>
                  {v.day} • {v.actor}
                  <small>
                    {v.calls} chamadas · {v.inputs} entrada · {v.outputs} saída
                    · {usd(v.amount)}
                  </small>
                </div>
              ))}
            </details>
            {!s.ledger.length && <p>Nenhuma chamada registrada.</p>}
            {s.ledger.map((v: Row) => (
              <div className="entry" key={v.task}>
                {v.actor} · {v.model} · {v.status} ·{" "}
                {usd(v.charge ?? v.reserved)}
                <small>
                  {when(v.created)} · {v.task} · {v.inputs} entrada ·{" "}
                  {v.outputs} saída
                </small>
              </div>
            ))}
          </section>
        </>
      )}
      {tab === 5 && (
        <section>
          <div className="line">
            <h2>Relatórios do NEXUS</h2>
            <button onClick={() => nav(12)}>Abrir aprovações</button>
          </div>
          {!s.report.length && (
            <p>
              Crie um fluxo de 7 etapas ou habilite a rotina para receber a
              primeira consolidação.
            </p>
          )}
          {s.report.map((v: Row) => (
            <div key={v.id} className="entry">
              <b>{v.goal}</b>
              <small>
                {when(v.updated)} · {v.mode} · {v.id}
              </small>
              {show(v.result)}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

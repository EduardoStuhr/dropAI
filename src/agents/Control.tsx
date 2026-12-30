import { Pilot } from "./Pilot";
import { DossierList } from "./DossierList";
import { useState } from "react";
import {
  Activity,
  ShieldCheck,
  ShoppingBag,
  Boxes,
  ArrowRight,
  ChevronRight,
  Network,
  LockKeyhole,
} from "lucide-react";
import type { Row } from "../core";
import "./control.css";
const usd = (n: number) =>
  !Number.isSafeInteger(n) ? "N/D" : "US$ " + (n / 1e6).toFixed(6);
const date = (n: number) =>
  new Date(n).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const diagnosis = (s: string) =>
  s === "Contrato recusado"
    ? "Contrato recusado · categoria anterior indisponível"
    : s;
const providers = ["OpenAI", "Shopify", "CJ"];
const glyph = [Activity, ShoppingBag, Boxes];
const summary = [
  "Responses · 10 perfis",
  "Admin GraphQL · leitura",
  "CJdropshipping · API 2.0",
];
const name: Record<string, string> = {
  mesa: "Mesa e tech • SKU em foco",
  mala: "Organizador de mala",
  cabos: "Estojo de cabos",
  rolo: "Rolo tira-pelos",
  fila: "Este fluxo",
  retrato: "Último retrato completo",
  C4: "C4 • referência em cache",
};
export function Connect({ s, off, act, open }: Row) {
  const c = s.connectivity;

  const locked = off || !c.authorized || s.control.paused;
  return (
    <div className="ac-connect">
      <div className="line">
        <div>
          <small className="ac-kicker">ACESSO E CONSUMO</small>
          <h2>Conectividade</h2>
        </div>
        <span className="ac-tag">
          <ShieldCheck size={15} />
          {c.authorized ? "Titular verificado" : "Titular a confirmar"}
        </span>
      </div>
      <div className="ac-providers">
        {[c.ai, c.shop, c.cj].map((item, i) => {
          const Icon = glyph[i],
            last = c.checks.find((v: Row) => v.service === providers[i]);
          return (
            <section key={i}>
              <div className="line">
                <b>
                  <Icon size={18} />
                  {providers[i]}
                </b>
                <small className={item.present ? "ac-amber" : ""}>
                  {item.present ? "Binding presente" : "Binding ausente"}
                </small>
              </div>
              <p>{summary[i]}</p>
              <small>
                Rotação {item.rotated ? "declarada" : "a confirmar"} ·{" "}
                {item.ready ? "Configuração habilitada" : "Bloqueado"}
              </small>
              <p>
                {last ? (
                  <>
                    {i === 2 ? (
                      <span role="status" aria-label="Diagnóstico C4">
                        {last.status === "Resposta CJ incompatível"
                          ? "C4 · Falha anterior sem categoria"
                          : last.status}
                      </span>
                    ) : (
                      diagnosis(last.status)
                    )}
                    <small>
                      {last.origin} · {last.mode} · {date(last.checked)}
                    </small>
                  </>
                ) : i === 2 ? (
                  "Variante C4 sem diagnóstico registrado"
                ) : (
                  "Acesso não testado nesta versão"
                )}
              </p>
              {i === 0 && (
                <>
                  <b>Saldo N/D</b>
                  <p>
                    Verifique Credit grants na organização da API e a
                    elegibilidade Business. A chave não indica saldo.
                  </p>
                  <small>
                    {c.ai.confirmed
                      ? "Custeio declarado"
                      : "Sem confirmação de custeio"}{" "}
                    · Assistida {c.ai.assisted ? "habilitada" : "bloqueada"} ·
                    Web {s.limits.search ? "configurada" : "desligada"}
                  </small>
                  <button onClick={open}>
                    Preparar teste de texto <ChevronRight size={16} />
                  </button>
                </>
              )}
              {i === 1 && (
                <>
                  <b>Versão exigida · {item.version}</b>
                  <p>
                    {item.coverage?.join(", ") ||
                      "Escopos efetivos desconhecidos"}{" "}
                    · {item.at ? date(item.at) : "Sem retrato validado"}
                  </p>
                  <small>
                    {item.confirmed ? "Escopo declarado" : "Escopo a confirmar"}{" "}
                    · {item.stage || "Sem lote"} · Uma página por confirmação.
                    Sem pedidos.
                  </small>
                  {item.sync?.messages.map((m: string) => (
                    <small className="ac-amber" key={m}>
                      {m}
                    </small>
                  ))}
                  {item.sync?.lastError && (
                    <p className="neg">
                      Última falha · {item.sync.lastError}. Confira o lote antes
                      de autorizar nova leitura.
                    </p>
                  )}
                  {item.sync?.scopeIssue && (
                    <small>Escopos recusados no último lote.</small>
                  )}
                  <button
                    disabled={locked || !item.ready}
                    onClick={() =>
                      confirm(
                        "Consultar somente uma página autorizada da Shopify?",
                      ) &&
                      act("probeShop", {
                        id: item.next?.run || crypto.randomUUID(),
                        page: item.next?.page || 0,
                      })
                    }
                  >
                    {item.sync?.expiredBatch
                      ? "Encerrar lote expirado"
                      : item.next
                        ? "Continuar leitura"
                        : "Ler primeiro lote"}
                  </button>
                </>
              )}
              {i === 2 && (
                <>
                  <b>C4 · {item.used} pontos reservados hoje · UTC</b>
                  <p>
                    Teto diário atual · {item.daily} pts. Por leitura ·{" "}
                    {item.single} pts. C4 é uma referência sem homologação.
                    Revisão e pontos de logística em Fornecedores.
                  </p>
                  {item.used >= 10 && (
                    <p>
                      Reserva de hoje mantida. Outra leitura exige novo dia UTC
                      e autorização.
                    </p>
                  )}
                  <b>Autenticação manual · QA</b>
                  {item.vault === undefined ? (
                    <p>Cofre indisponível neste contexto</p>
                  ) : (
                    <>
                      <p>
                        Cofre {item.vault ? "configurado" : "pendente"} ·
                        emissão e renovação{" "}
                        {item.auth ? "habilitadas" : "bloqueadas"} · pontos de
                        autenticação N/D · leitura C4{" "}
                        {item.read ? "habilitada" : "bloqueada"}
                      </p>
                      <small>
                        {item.expires ? (
                          <>
                            Validade registrada até {date(item.expires)} ·
                            renovação até {date(item.refreshUntil)}
                          </>
                        ) : (
                          "Nenhum par registrado"
                        )}
                      </small>
                      {item.last && (
                        <p>
                          {item.last.mode === "issue" ? "Emissão" : "Renovação"}{" "}
                          · {date(item.last.started)} ·{" "}
                          {item.last.status || "Pendente de reconciliação"}
                        </p>
                      )}
                      {item.cooldown > Date.now() && (
                        <small>
                          Nova autenticação a partir de {date(item.cooldown)}
                        </small>
                      )}
                      {item.next &&
                        (item.prepared ? (
                          <button
                            disabled={locked}
                            onClick={() =>
                              confirm(
                                "Confirmar uma chamada à CJ sem logout? O cache de 24 h não comprova revogação.",
                              ) &&
                              act("confirmCJ", {
                                id: item.prepared.id,
                                mode: item.prepared.mode,
                              })
                            }
                          >
                            Confirmar{" "}
                            {item.prepared.mode === "issue"
                              ? "emissão"
                              : "renovação"}{" "}
                            em até 2 min
                          </button>
                        ) : (
                          <button
                            disabled={locked}
                            onClick={() =>
                              act("prepareCJ", {
                                id: crypto.randomUUID(),
                                mode: item.next,
                              })
                            }
                          >
                            Preparar{" "}
                            {item.next === "issue" ? "emissão" : "renovação"}
                          </button>
                        ))}
                    </>
                  )}
                  <button
                    disabled={
                      locked || !item.ready || item.used + 10 > item.daily
                    }
                    onClick={() =>
                      confirm(
                        "Consultar somente a variante C4 por até 10 pontos?",
                      ) &&
                      act("probeCJ", {
                        id: crypto.randomUUID(),
                        kind: "variant",
                      })
                    }
                  >
                    Consultar variante C4 · 10 pts
                  </button>
                  {item.latest && (
                    <details>
                      <summary>
                        Última referência · {date(item.latest.observed)}
                      </summary>
                      <pre>{JSON.stringify(item.latest, null, 2)}</pre>
                    </details>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
      <Pilot status={c.pilot} locked={locked || s.control.scheduled!==false} act={act}/>
      <section>
        <h2>Antes de uma chamada externa</h2>
        <p>
          Somente em QA com titular verificado, rotação declarada e limites
          aprovados. A sonda usa Luna uma única vez com até 128 tokens de saída
          e sem ferramentas. Nenhuma ação comercial é autorizada.
        </p>
        <small>
          {c.qa ? c.origin : "Ambiente sem autorização externa"} · Nível{" "}
          {s.control.level} ·{" "}
          {s.control.paused
            ? "Pausa ativa"
            : "Agenda e execução manual são independentes"}
        </small>
      </section>
    </div>
  );
}
function estimate(s: Row, actor: string, mode: string, subject = "") {
  const c = s.connectivity,
    op = s.ops.find((v: Row) => v.name === actor),
    l = s.limits;
  const model = mode === "Sonda" ? "gpt-6-luna" : op.model || l.defaultModel;
  const batch =
    mode === "Pesquisa" && c.researchSubjects?.[subject]?.actor === actor;
  const cap = batch ? c.batchRates?.[model] : c.rates[model]?.[mode];
  const session = batch ? c.researchSession : null;
  const effective = session
    ? {
        ...l,
        web: session.cap,
        daily: session.cap,
        model: session.cap,
        run: session.cap,
        task: session.cap,
      }
    : l;
  const financial = c.billingBlock || (mode === "Pesquisa" && c.webBlock);
  if (financial) return { model, cap, reason: financial };
  const reason = session?.blocked
    ? "Pesquisa suspensa após divergência. Reconciliar o consumo antes de outro ensaio."
    : session &&
        (session.calls >= Math.min(40, l.calls, s.config.calls) ||
          session.spent + cap > session.cap)
      ? "Cota diária insuficiente para reservar outro lote"
      : batch &&
          (!session || model !== "gpt-6-luna" || s.control.scheduled !== false)
        ? "Exige sessão QA Luna vigente e agenda desligada"
        : !Number.isSafeInteger(cap)
          ? "Modelo indisponível"
          : !c.authorized
            ? "Titular não confirmado"
            : !c.qa
              ? "QA não autorizado"
              : !op.enabled
                ? "Perfil desativado"
                : s.control.paused
                  ? "Pausa ativa"
                  : !c.ai.present
                    ? "Binding ausente"
                    : mode !== "Sonda" && !c.ai.assisted
                      ? "Modo assistido desativado"
                      : !c.ai.ready || s.control.level < 2
                        ? "Verifique rotação, nível e custeio"
                        : mode === "Sonda" && !c.ai.probe
                          ? "Sonda já reservada"
                          : mode === "Pesquisa" &&
                              (!l.search || effective.web < cap)
                            ? "Pesquisa bloqueada"
                            : !cap ||
                                !Math.min(l.calls, s.config.calls) ||
                                Math.min(
                                  l.monthly,
                                  effective.daily,
                                  effective.model,
                                  effective.run,
                                  effective.task,
                                  session ? session.cap : s.config.daily,
                                  s.config.monthly,
                                  session ? session.cap : op.cap,
                                ) < cap
                              ? "Teto insuficiente"
                              : "";
  return { model, cap, reason };
}
export function Composer({ actor, mode, s, goal, setGoal, act, off }: Row) {
  const c = s.connectivity,
    tools: string[] = c.grants[actor];
  const [which, W] = useState(tools[0]),
    [choice, C] = useState("");
  const tool = mode === "Assistida" ? which : "";
  const list: string[] = tool
    ? c.choices[tool]
    : mode === "Pesquisa"
      ? [
          ...Object.keys(c.researchSubjects || {}).filter(
            (k) => c.researchSubjects[k].actor === actor,
          ),
          ...c.choices.evidence,
        ]
      : [];
  const subject = choice || list[0] || "";
  const { model, cap, reason } = estimate(s, actor, mode, subject);
  const fixed = ["Pesquisa", "Sonda"].includes(mode);
  const recent = mode === "Pesquisa" && c.dossiers?.recent?.[subject];
  const slots =
    mode === "Pesquisa" &&
    c.researchSubjects?.[subject] &&
    c.researchSession?.capacity;
  return (
    <div className="ac-prepare">
      <small>
        {model} ·{" "}
        {mode === "Assistida" ? "2 rodadas • 1 ferramenta" : "1 rodada"} ·{" "}
        {cap ? usd(cap) : "Teto N/D"} de reserva interna
      </small>
      {mode === "Proposta" && (
        <small>
          O NEXUS escolhe uma combinação de 1 a 4 agentes. O servidor define as
          dependências. Revise a cobertura do objetivo antes de distribuir.
        </small>
      )}
      {tool && (
        <label>
          Ferramenta autorizada
          <select
            value={tool}
            onChange={(e) => {
              W(e.target.value);
              C("");
            }}
          >
            {tools.map((n) => (
              <option key={n} value={n}>
                {c.descriptions[n]}
              </option>
            ))}
          </select>
        </label>
      )}
      {list.length > 0 && (
        <label>
          {["evidence", "economics"].includes(tool) || mode === "Pesquisa"
            ? "Tema de pesquisa • sem produto confirmado"
            : "Referência"}
          <select value={subject} onChange={(e) => C(e.target.value)}>
            {list.map((k) => (
              <option value={k} key={k}>
                {c.researchSubjects?.[k]?.label || name[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === "Pesquisa" && c.dossiers && <DossierList view={c.dossiers} />}
      {mode === "Pesquisa" && c.researchProgress && (
        <small>
          Histórico (até 200 lotes, inclusive vencidos) · fornecedores indicados{" "}
          {c.researchProgress.suppliers}/10 · produtos indicados{" "}
          {c.researchProgress.products}/50 · SKU citado{" "}
          {c.researchProgress.exactSkuQuoted}. Nenhum finalista aprovado por
          esta etapa.
        </small>
      )}
      {mode === "Pesquisa" && c.researchSubjects?.[subject] && (
        <small>
          A pesquisa local das fichas dispensa IA e chamadas. Na web, a reserva
          deste lote é {usd(cap)} e o teto diário padrão configurado é{" "}
          {usd(s.limits.daily)}. Até quatro observações por lote, uma resposta
          com até duas ações web e citações por observação. Dados extraídos são
          não verificados.{" "}
          {c.researchSession
            ? "Sessão temporária QA · até US$ 1 no dia BRT " +
              c.researchSession.day +
              " · " +
              c.researchSession.calls +
              " de " +
              Math.min(40, s.config.calls, s.limits.calls) +
              " respostas · " +
              usd(c.researchSession.spent) +
              " contabilizados, incluindo reservas."
            : "Sessão temporária inativa."}
        </small>
      )}
      {slots && (
        <small>
          {slots.remaining} chamadas restantes pelo limite diário. Orçamento
          disponível para {slots.fullReservations} reservas integrais no
          momento, antes dos demais bloqueios. Não há garantia de resultados.
        </small>
      )}
      {recent && (
        <small className="ac-amber">
          Tema já consultado em {date(recent.at)} · fluxo {recent.run} ·{" "}
          {recent.accepted} observações. Confira o lote e as fichas antes de
          consumir outra chamada.
        </small>
      )}
      {fixed ? (
        <p>
          {mode === "Sonda"
            ? "Texto fixo de verificação. Sem busca ou dados do painel."
            : "Consulta pública predefinida com exigência de citações. Sem mensagens privadas."}
        </p>
      ) : (
        <textarea
          aria-label="Objetivo da análise"
          placeholder="Descreva o objetivo sem dados pessoais"
          maxLength={320}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
        />
      )}
      <small>
        Não inclua dados pessoais, segredos, links ou comandos. Preparar só
        registra a tarefa. Executar exige confirmação separada.
      </small>
      {reason && (
        <span className="ac-amber">
          <LockKeyhole size={14} /> Execução bloqueada · {reason}
        </span>
      )}
      <button
        className="primary"
        disabled={
          off ||
          !c.authorized ||
          !s.ops.find((v: Row) => v.name === actor).enabled ||
          s.control.paused ||
          (!fixed && !goal.trim())
        }
        onClick={() =>
          act("stage", {
            actor,
            mode,
            goal: fixed ? "" : goal,
            subject,
            tool,
            id: crypto.randomUUID(),
          })
        }
      >
        Preparar para revisão <ArrowRight size={15} />
      </button>
    </div>
  );
}
export function Step({ s, t, act, off }: Row) {
  const c = s.connectivity;
  const { model, cap, reason } = estimate(
    s,
    t.actor,
    t.mode,
    t.kind?.split(":")[1],
  );
  const data = t.result ? JSON.parse(t.result) : null;
  const next = c.rounds.find((v: Row) => v.task === t.id + ":2");
  const locked = off || !c.authorized;
  const waiting = JSON.parse(t.parents).some((p: string) =>
    s.tasks.some((x: Row) => x.id === p && x.state !== "Concluída"),
  );
  return (
    <div className="ac-step">
      <small>
        Fluxo {t.run.slice(0, 8)} · {data?.model || model} · {t.kind}
      </small>
      {t.reserved ? (
        <p>
          1ª rodada · {usd(t.charge ?? t.reserved)}{" "}
          {t.charge == null ? "reservado" : "estimado pelo uso"} ·{" "}
          {t.charge == null && !t.inputs && !t.outputs
            ? "uso N/D"
            : t.inputs + " / " + t.outputs + " tokens"}
          <small>{diagnosis(t.status)}</small>
          {next && (
            <>
              <br />
              2ª rodada · {usd(next.charge ?? next.reserved)}{" "}
              {next.charge == null ? "reservado" : "estimado pelo uso"} ·{" "}
              {next.charge == null
                ? "uso N/D"
                : next.inputs + " / " + next.outputs + " tokens"}
              <small>{diagnosis(next.status)}</small>
            </>
          )}
        </p>
      ) : (
        <p>Reserva interna · {cap ? usd(cap) : "N/D"}</p>
      )}
      {data?.research?.version === 1 && t.state === "Concluída" && (
        <>
          <button
            disabled={locked || s.control.paused}
            onClick={() =>
              confirm(
                "Revisão local das lacunas por APOLLO, sem consulta externa?",
              ) &&
              act("reviewResearch", { id: crypto.randomUUID(), sourceId: t.id })
            }
          >
            APOLLO · revisar lacunas sem custo de IA
          </button>
          {c.qa && data.research.observations?.length > 0 && (
            <button
              disabled={
                locked || s.control.paused || s.control.scheduled !== false
              }
              onClick={() =>
                confirm(
                  "Conferir este lote com seis perfis locais e reutilizar a revisão APOLLO existente? Sem custo de IA ou despacho.",
                ) &&
                act("routeResearch", {
                  id: crypto.randomUUID(),
                  sourceId: t.id,
                })
              }
            >
              Encaminhar lote · seis análises locais
            </button>
          )}
        </>
      )}
      {data?.plan && (
        <>
          <h2>
            <Network size={16} /> Proposta de distribuição
          </h2>
          <small>
            {data.plan.length} de 4 etapas · Distribuir exige confirmação. Cada
            execução precisa de aprovação separada.
          </small>
          {data.plan.map((x: Row, i: number) => (
            <p key={i}>
              {i + 1}. {x.actor} · {x.tool} · {name[x.subject]}
              <small>
                Após{" "}
                {x.after.map((n: number) => n + 1).join(", ") || "confirmação"}{" "}
                · {usd(estimate(s, x.actor, "Assistida").cap)}
              </small>
            </p>
          ))}
          {t.distributed ? (
            <small>Distribuído · consulte Tarefas</small>
          ) : (
            <button
              disabled={locked || s.control.paused}
              onClick={() => act("distribute", { id: t.id })}
            >
              Distribuir sem executar
            </button>
          )}
        </>
      )}
      {t.state === "Aguardando aprovação" && (
        <>
          {(waiting || reason) && (
            <small className="ac-amber">
              {waiting ? "Aguardando dependência" : reason}
            </small>
          )}
          <button
            className="primary"
            disabled={locked || !!reason || waiting}
            onClick={() =>
              confirm(
                (t.mode === "Pesquisa" && c.dossiers?.recent?.[t.kind.slice(4)]
                  ? "Já existe um lote recente para este tema. Repetir consome uma nova chamada. "
                  : "") +
                  "Autorizar esta etapa de leitura com reserva interna de " +
                  usd(cap) +
                  "?",
              ) && act("execute", { id: t.id, model, cap })
            }
          >
            Confirmar e executar
          </button>
        </>
      )}
      {["Aguardando aprovação", "Em execução"].includes(t.state) && (
        <button disabled={locked} onClick={() => act("abort", { id: t.id })}>
          Cancelar etapa
        </button>
      )}
    </div>
  );
}

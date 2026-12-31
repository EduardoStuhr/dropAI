import { ServicePanel } from "./ServicePanel";
import { LogisticsDecisionPanel } from "./LogisticsDecisionPanel";
import { readNotice, readFailure } from "./read-stage";
import { GuboFlowPanel } from "./GuboFlowPanel";
import { GuboPanel } from "./GuboPanel";
import { useState, useEffect, useRef } from "react";
import {
  ListChecks,
  RefreshCw,
  ShieldOff,
  FileCheck2,
  LockKeyhole,
} from "lucide-react";
import type { Row } from "../core";
import "./ops.css";
export function Operations({
  api,
  paused,
  scheduled,
  invalidControl,
  read,
}: Row) {
  const blocked = invalidControl || paused !== false || scheduled !== false;
  const [state, set] = useState<Row>(),
    [stage, select] = useState("intake"),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [orderSnapshot, setOrderSnapshot] = useState<Row>(),
    [showTraining, setShowTraining] = useState(false);
  const generation = useRef(0);
  async function load() {
    generation.current++;
    setOrderSnapshot(undefined);
    try {
      set(await api("procedures"));
      warn("");
    } catch {
      set(undefined);
      warn("Checklist indisponível. Confira a sessão do titular em QA.");
    }
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    generation.current++;
    setOrderSnapshot(undefined);
  }, [blocked, read]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") {
        generation.current++;
        setOrderSnapshot(undefined);
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => {
    if (!orderSnapshot) return;
    const expires = setTimeout(() => setOrderSnapshot(undefined), 5 * 60000);
    return () => clearTimeout(expires);
  }, [orderSnapshot]);
  async function readOrders() {
    if (
      !state?.orderRead?.configured ||
      blocked ||
      read ||
      busy ||
      !confirm(
        "Consultar uma página de metadados de pedidos no Shopify? Somente leitura privada, sem receita, pagamento, expedição ou dados do cliente.",
      )
    )
      return;
    wait(true);
    warn("");
    setOrderSnapshot(undefined);
    const attempt = ++generation.current;
    try {
      const result = await api("procedures", {
        op: "readOrders",
        id: crypto.randomUUID(),
        confirmation: "READ_ORDER_METADATA_ONCE",
      });
      if (generation.current === attempt) setOrderSnapshot(result);
    } catch (err) {
      if (attempt === generation.current) warn(readNotice(err));
    } finally {
      wait(false);
    }
  }
  const row = state?.steps.find((s: Row) => s.stage === stage);
  async function review() {
    if (
      !row ||
      !state ||
      read ||
      busy ||
      !confirm(
        (row.reviewed ? "Retirar a revisão" : "Registrar a leitura") +
          " do procedimento? Sem efeito em pedidos, estoque ou pagamentos.",
      )
    )
      return;
    wait(true);
    try {
      await api("procedures", {
        id: crypto.randomUUID(),
        stage,
        edition: state.edition,
        version: row.version,
        decision: row.reviewed ? "revoke" : "review",
      });
      await load();
    } catch {
      warn("Revisão não confirmada. Atualize antes de continuar.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="procedures">
      <section>
        <div className="line">
          <h2>
            <ShieldOff size={17} />
            Pedidos não integrados
          </h2>
          <button onClick={load} disabled={busy}>
            <RefreshCw size={14} />
            Atualizar checklist
          </button>
        </div>
        <p>
          Quantidade operacional, vendas e pagamentos comprovados · N/D.{" "}
          {state?.orderRead?.configured
            ? "Leitura pontual separada configurada, ainda sem integração operacional."
            : "A permissão read_orders está fora do escopo autorizado ou a leitura separada está desligada. Nenhuma consulta de pedido está disponível."}
        </p>
        <small>
          Revisão privada de procedimentos. Sem simulação, envio, alteração de
          estoque ou movimentação financeira.
        </small>
        {Array.isArray(state?.titanC7) && state.titanC7.length > 0 && (
          <section aria-label="Tarefas TITAN de compra C7">
            <h2>TITAN · aviso de compra C7</h2>
            <p>
              O TITAN prepara o aviso por e-mail, e você mesmo paga cada pedido no C7 e solicita a nota fiscal de 4%.
              Encaminhamento, pagamento e escrita no fornecedor continuam
              bloqueados. Sem checkout automático.
            </p>
            {state.titanC7.map((task: Row) => (
              <div key={task.sku}>
                <b>
                  {task.actor} · {task.title}
                </b>
                <small>
                  {task.status} · NF R${" "}
                  {(Number(task.nfCents) / 100).toFixed(2).replace(".", ",")} por
                  item · {task.nfStep}
                </small>
                <p>{(task.steps as string[]).join(" · ")}</p>
              </div>
            ))}
          </section>
        )}
        {state?.supplierData === "indisponivel" && (
          <p role="alert">
            Vínculos do C7 indisponíveis · N/D. Os custos e as tarefas do TITAN
            não foram substituídos por dados anteriores. Atualize para tentar
            novamente.
          </p>
        )}
        {state?.logistics && (
          <section aria-label="Painel logístico QA">
            <h2>Logística C7 · QA</h2>
            <p>
              Simulação. Pedidos reais · N/D. Postagem em até{" "}
              {state.logistics.dispatchSlaBusinessDays} dias úteis. Rastreio e e-mail de envio são
              executados somente na Shopify simulada do QA. Compra, pagamento e
              demais mensagens continuam bloqueados.
            </p>
            <LogisticsDecisionPanel logistics={state.logistics} api={api} read={!!read} />
            <h3>Transportadora por destino</h3>
            <small>
              Cotações anteriores registradas, usadas como referência. Confirmar
              a cotação do pedido no C7.
            </small>
            {state.logistics.carriers.map((c: Row) => (
              <div key={c.uf + String(c.quoteKey)}>
                <b>
                  {c.uf}
                  {c.quoteKey ? " · " + c.quoteKey : ""}
                </b>
                <small>
                  {c.status}
                  {c.chosen
                    ? " · " + c.chosen.carrier + " R$ " + ((Number(c.chosen.cents) / 100).toFixed(2).replace(".", ","))
                    : ""}
                  {c.chargedCents !== null
                    ? " · frete cobrado R$ " + ((Number(c.chargedCents) / 100).toFixed(2).replace(".", ","))
                    : ""}
                  {c.freightMarginCents !== null
                    ? " · diferença R$ " + ((Number(c.freightMarginCents) / 100).toFixed(2).replace(".", ","))
                    : ""}
                </small>
                {c.noCarrierNext && <small>{c.noCarrierNext}</small>}
              </div>
            ))}
            <h3>Custo no fornecedor (1 unidade, sem frete)</h3>
            {state.logistics.costs.length === 0 && (
              <p>
                {state.logistics.supplierData === "indisponivel"
                  ? "Custos indisponíveis · N/D."
                  : "Nenhum produto C7 ativo no banco."}
              </p>
            )}
            {state.logistics.costs.map((c: Row) => (
              <div key={c.sku}>
                <b>{c.sku}</b>
                <small>
                  Produto R$ {((Number(c.productCents) / 100).toFixed(2).replace(".", ","))} · NF 4% R$ {((Number(c.nfCents) / 100).toFixed(2).replace(".", ","))} ·
                  embalagem R$ {((Number(c.packCents) / 100).toFixed(2).replace(".", ","))} · frete cotado no C7
                </small>
              </div>
            ))}
            <h3>Trocas e devoluções · exemplos</h3>
            {state.logistics.returns.map((r: Row) => (
              <div key={r.reason}>
                <b>
                  {r.reason} · {r.owner}
                </b>
                <small>{r.customerRight}</small>
                <p>{r.c7Path}</p>
              </div>
            ))}
            <ul>
              {state.logistics.rules.map((rule: string) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
        )}
        {state?.agents && (
          <section aria-label="Painel dos agentes QA">
            <h2>Agentes de IA · QA</h2>
            <p>
              Simulação com dados sanitizados. Cada agente só faz leitura e
              rascunho dentro do seu papel. Ações viram pedido de aprovação do
              titular. Estado da rotina diária no QA:{" "}
              {state.activation
                ? state.activation.enabled
                  ? "ligada"
                  : "desligada"
                : "N/D"}
              . Produção continua sem rotina diária.
            </p>
            <h3>Papéis e permissões</h3>
            {state.agents.roles.map((r: Row) => (
              <div key={r.agent}>
                <b>
                  {r.agent} · {r.area}
                </b>
                <small>
                  Rascunhos: {(r.drafts as string[]).join(", ")}
                  {(r.mayRequest as string[]).length
                    ? " · pode pedir aprovação para: " + (r.mayRequest as string[]).join(", ")
                    : ""}
                </small>
              </div>
            ))}
            <h3>Passagens de tarefa</h3>
            <ul>
              {state.agents.handoffs.map((h: Row) => (
                <li key={h.from + h.to + h.what}>
                  {h.from} → {h.to}: {h.what}
                </li>
              ))}
            </ul>
            <h3>Rotinas do ciclo diário</h3>
            <ul>
              {state.agents.routines.map((r: Row) => (
                <li key={r.at + r.actor}>
                  {r.at} · {r.actor} · {r.routine} ({r.item})
                </li>
              ))}
            </ul>
            <p>
              Simulação de {state.agents.simulation.day}:{" "}
              {state.agents.simulation.steps} rotinas,{" "}
              {state.agents.simulation.approvalsPending} aprovações pendentes,{" "}
              {state.agents.simulation.auditEntries} registros de auditoria,{" "}
              SENTINEL {state.agents.simulation.sentinelOk ? "sem achados" : "com achados"},{" "}
              {state.agents.simulation.externalEffects} efeitos externos.
            </p>
            <ul>
              {state.agents.rules.map((rule: string) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
        )}
        {state && !state.activation && (
          <p role="alert">Ativação dos agentes indisponível · N/D.</p>
        )}
        {state?.activation && (
          <section aria-label="Ativação dos agentes QA">
            <h2>Ativação dos agentes · QA</h2>
            <p>
              Rotina diária {state.activation.enabled ? "ligada" : "desligada"}{" "}
              no QA (cron {state.activation.cron}, 07:00 BRT). IA:{" "}
              {state.activation.flags.ai ? "ligada" : "desligada"} · teto R 
              {state.activation.budget.monthlyBrl}/mês (US 
              {(state.activation.budget.monthlyMicroUsd / 1e6).toFixed(2)} a R 
              {state.activation.budget.brlPerUsd}/US$), teto diário US 
              {(state.activation.budget.dailyMicroUsd / 1e6).toFixed(2)}. Gasto
              no mês:{" "}
              {typeof state.activation.budget.spentMonthMicroUsd === "number"
                ? "US" +
                  "$" +
                  " " +
                  (state.activation.budget.spentMonthMicroUsd / 1e6).toFixed(4)
                : "N/D"}
              . Execução após aprovação:{" "}
              {state.activation.flags.execution
                ? "ligada (simulada)"
                : "desligada"}
              . E-mail: {state.activation.flags.email ? "ligado" : "desligado"}.
              Produção continua desligada.
            </p>
            {!read && (
              <button
                disabled={busy}
                onClick={async () => {
                  wait(true);
                  try {
                    await api("procedures", { op: "agentCycle" });
                    await load();
                  } catch {
                    warn(
                      "Ciclo não confirmado. Atualize o painel para conferir o registro.",
                    );
                  } finally {
                    wait(false);
                  }
                }}
              >
                Rodar ciclo diário agora (QA)
              </button>
            )}
            {state.activation.unavailable?.length > 0 && (
              <p role="alert">
                Dados indisponíveis · N/D:{" "}
                {(state.activation.unavailable as string[]).join(", ")}.
                Atualize para tentar novamente.
              </p>
            )}
            <h3>Aprovações do QA · simulação</h3>
            {state.activation.approvals.length === 0 && (
              <p>
                {state.activation.unavailable?.includes("aprovações")
                  ? "Aprovações indisponíveis · N/D."
                  : "Nenhum pedido."}
              </p>
            )}
            {state.activation.approvals.map((a: Row) => (
              <div key={a.id}>
                <b>
                  {a.id} · {a.actor} · {a.action} · {a.status}
                  {a.executed ? " · executado (simulado)" : ""}
                </b>
                <small>{a.summary}</small>
                {!read && a.status === "pendente" && (
                  <>
                    <button
                      disabled={busy}
                      onClick={async () => {
                        if (!confirm("Aprovar " + a.id + "? MERCURY e IRIS executam só no adaptador simulado do QA.")) return;
                        wait(true);
                        try {
                          await api("procedures", { op: "agentApproval", id: a.id, decision: "aprovar" });
                          await load();
                        } catch {
                          warn(
                            "Decisão não confirmada. Atualize o painel para conferir o registro.",
                          );
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      Aprovar
                    </button>
                    <button
                      disabled={busy}
                      onClick={async () => {
                        wait(true);
                        try {
                          await api("procedures", { op: "agentApproval", id: a.id, decision: "recusar" });
                          await load();
                        } catch {
                          warn(
                            "Decisão não confirmada. Atualize o painel para conferir o registro.",
                          );
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      Recusar
                    </button>
                  </>
                )}
              </div>
            ))}
            <h3>Caixa de saída de e-mail</h3>
            {state.activation.outbox.length === 0 && (
              <p>
                {state.activation.unavailable?.includes("e-mails")
                  ? "E-mails indisponíveis · N/D."
                  : "Nenhum e-mail."}
              </p>
            )}
            {state.activation.outbox.map((m: Row) => (
              <div key={m.id}>
                <b>
                  {m.id} · {m.status}
                </b>
                <small>
                  {m.recipient} · {m.subject}
                  {m.detail ? " · " + m.detail : ""}
                </small>
              </div>
            ))}
            <h3>Últimos ciclos</h3>
            {state.activation.runs.length === 0 && (
              <p>
                {state.activation.unavailable?.includes("ciclos")
                  ? "Ciclos indisponíveis · N/D."
                  : "Nenhum ciclo registrado."}
              </p>
            )}
            <ul>
              {state.activation.runs.map((r: Row) => (
                <li key={r.day}>
                  {r.day} · {r.trigger} · {r.status} · IA: {r.ai_status}
                </li>
              ))}
            </ul>
            <p>
              Auditoria:{" "}
              {state.activation.unavailable?.includes("auditoria")
                ? "indisponível · N/D"
                : state.activation.audit?.ok
                  ? "cadeia íntegra"
                  : "cadeia com falha"}
              .
            </p>
          </section>
        )}
        {blocked &&
          (state?.orderRead?.configured || state?.gubo?.configured) && (
            <p role="status">
              {
                readFailure(
                  invalidControl ? "CONTROL" : paused ? "PAUSED" : "SCHEDULED",
                ).error
              }{" "}
              A leitura manual exige fila retomada e agenda desligada.
            </p>
          )}
        {state?.orderRead?.configured && (
          <div className="orderReadActions">
            <button disabled={read || blocked || busy} onClick={readOrders}>
              Consultar metadados de pedidos
            </button>
            <small>
              App distinto · somente leitura · limite de três tentativas por dia
              UTC, intervalo de um minuto.
            </small>
          </div>
        )}
        {orderSnapshot && !blocked && !read && (
          <section
            className="orderPreview"
            aria-label="Leitura pontual de pedidos"
          >
            <h2>Leitura pontual · sem liberação de venda</h2>
            <small>
              {orderSnapshot.source} ·{" "}
              {new Date(orderSnapshot.readAt).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}{" "}
              BRT · referências temporárias válidas só nesta leitura. Expira em
              cinco minutos.
            </small>
            <p>
              NO-GO. Pedidos de teste excluídos de receita e expedição. Sem
              comprovação de captura real ou recebimento bancário. Status
              Shopify não confirma entrega.
            </p>
            <p>
              {orderSnapshot.rows.length
                ? `${orderSnapshot.rows.length} registros retornados nesta página.`
                : "Nenhum registro retornado nesta página. Não é total de vendas."}{" "}
              {orderSnapshot.moreOrders
                ? "Há outras páginas, não consultadas."
                : "A página não indica outra página. A API cobre até 60 dias."}
            </p>
            {orderSnapshot.rows.map((r: Row) => (
              <div className="orderMeta" key={r.ref}>
                <b>
                  {r.ref} · {r.classification}
                </b>
                <small>
                  Criado em{" "}
                  {new Date(r.createdAt).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}{" "}
                  · Atualizado em{" "}
                  {new Date(r.updatedAt).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}{" "}
                  BRT
                </small>
                <p>
                  Valor atual informado:{" "}
                  {(r.orderTotalCents / 100).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  })}{" "}
                  · não é receita.
                </p>
                <small>
                  Flag de teste: {r.test ? "sim" : "não, requer revisão"} ·
                  Cancelado: {r.cancelled ? "sim" : "não"} · Financeiro exibido:{" "}
                  {r.paymentDisplay ?? "N/D"} · Expedição exibida:{" "}
                  {r.fulfillmentDisplay}
                </small>
                <small>
                  {r.lines
                    .map((l: Row) => `${l.ref}: ${l.currentQuantity}`)
                    .join(" · ") || "Sem linhas retornadas"}
                  .{" "}
                  {r.moreLines
                    ? "Outras linhas não consultadas."
                    : "Quantidade atual informada (não prova de estoque)."}
                </small>
              </div>
            ))}
            <button
              onClick={() => {
                generation.current++;
                setOrderSnapshot(undefined);
              }}
            >
              Ocultar leitura
            </button>
          </section>
        )}
      </section>
      {state && <ServicePanel api={api} blocked={blocked} read={read} />}
      {state?.gubo && (
        <GuboPanel status={state.gubo} api={api} paused={blocked} read={read} />
      )}
      {state?.flow && (
        <GuboFlowPanel
          flow={state.flow}
          api={api}
          blocked={blocked || read || busy}
          refresh={load}
        />
      )}
      {state?.training && (
        <section className="proc-training">
          <h2>Exercício de recebimento e fornecedor</h2>
          <small>
            {state.training.id} · {state.training.mode}
          </small>
          <p>
            {state.training.observation.banner} · transação de teste confirmada.
            O rótulo “Pago” e a timeline “Processado” são do teste Pix. Item não
            comercial e sem frete.
          </p>
          <p>
            Sem prova de débito, crédito ou liquidação. Excluído de receita e
            expedição. Registro de envio de e-mail não comprova recebimento.{" "}
            {state.training.actual.decision} · NO-GO.
          </p>
          <button
            aria-expanded={showTraining}
            onClick={() => setShowTraining(!showTraining)}
          >
            {showTraining
              ? "Ocultar exercício"
              : "Ver exercício dos quatro agentes"}
          </button>
          {showTraining && (
            <>
              <p>
                Valor exibido:{" "}
                {(state.training.observation.amountCents / 100).toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" },
                )}{" "}
                · não é receita.
              </p>
              {state.training.duties.map((d: Row) => (
                <div className="orderMeta" key={d.actor}>
                  <b>{d.actor}</b>
                  <p>{d.instruction}</p>
                </div>
              ))}
              <p>{state.training.retry}</p>
              <h3>Cenários hipotéticos · não são pedidos</h3>
              {state.training.counterfactuals.map((c: Row) => (
                <div className="orderMeta" key={c.label}>
                  <b>{c.label}</b>
                  <small>{c.decision} · NO-GO</small>
                  {c.alerts.map((a: Row) => (
                    <p key={a.actor + a.action}>
                      Revisão interna · {a.actor} — {a.action}
                    </p>
                  ))}
                </div>
              ))}
              <small>
                Regras determinísticas e instruções de contexto. Nenhum modelo
                foi executado ou retreinado, nenhuma ação comercial autorizada.
              </small>
            </>
          )}
        </section>
      )}
      {error && (
        <p role="alert" className="neg">
          {error}
        </p>
      )}
      {!state && !error && <p role="status">Consultando procedimentos…</p>}
      {state && row && (
        <div className="proc-split">
          <section>
            <h2>
              <ListChecks size={17} />
              Procedimentos
            </h2>
            <div className="proc-menu">
              {state.steps.map((s: Row) => (
                <button
                  disabled={busy}
                  key={s.stage}
                  aria-pressed={row.stage === s.stage}
                  onClick={() => select(s.stage)}
                >
                  {s.title}
                  {s.reviewed && (
                    <FileCheck2 aria-label="Leitura registrada" size={15} />
                  )}
                </button>
              ))}
            </div>
          </section>
          <section>
            <small>
              EDIÇÃO {state.edition} · {row.actor} · SOMENTE ANÁLISE
            </small>
            <h2>{row.title}</h2>
            <p>Documentos e confirmações necessários para esta etapa</p>
            {row.proof.map((x: string) => (
              <div className="proc-gap" key={x}>
                <LockKeyhole size={15} />
                <span>{x}</span>
                <b>N/D</b>
              </div>
            ))}
            <div className="proc-note">
              <strong>Ponto de interrupção</strong>
              <p>{row.stop}</p>
            </div>
            <p>
              A leitura do checklist não comprova os requisitos e não autoriza
              transações.
            </p>
            <button
              className={row.reviewed ? "stop" : "primary"}
              disabled={read || busy || !!error || (paused && !row.reviewed)}
              onClick={review}
            >
              {row.reviewed ? "Revogar registro" : "Registrar leitura"}
            </button>
            {paused && (
              <p>Pausa ativa. Apenas consulta e retirada de revisão.</p>
            )}
            {row.history.map((h: Row) => (
              <p key={h.version}>
                v{h.version} ·{" "}
                {h.decision === "review"
                  ? "Leitura registrada"
                  : "Revisão retirada"}{" "}
                · Titular ·{" "}
                {new Date(h.at).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}{" "}
                BRT
              </p>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}

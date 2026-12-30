import { useState, useRef } from "react";
import { ClipboardList, ShieldCheck } from "lucide-react";
import type { Row } from "../core";

const when = (n: number) =>
  new Date(n).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const usd = (n: number) => "US$ " + (n / 1e6).toFixed(6).replace(".", ",");
function Workload({ report }: Row) {
  const [all, setAll] = useState(false);
  const list = report.profiles.filter((p: Row) => all || p.alerts.length);
  return (
    <details className="svc-report">
      <summary>Relatório dos dez agentes · {report.day} BRT</summary>
      <p>
        Histórico de tarefas da política vigente. QA exige canal e recibo
        compatíveis. Simuladas são respostas marcadas offline na política
        vigente. O acervo de laboratório fica fora. Sem prova inclui conclusões
        sem confirmação suficiente. Falhas históricas podem ter sido resolvidas.
      </p>
      <p>
        Estimativas internas e reservas do dia por perfil, incluindo tentativas.
        Consulte os limites globais e mensais em Prontidão → Plano operacional.
        O limite do perfil não é saldo disponível. Fatura N/D. O histórico não
        discrimina gravações de cache e tier.
      </p>
      <button aria-pressed={all} onClick={() => setAll(!all)}>
        {all ? "Somente com alertas" : "Ver todos os perfis"}
      </button>
      {!list.length && <p>Nenhum alerta neste recorte.</p>}
      <div className="svc-cards">
        {list.map((p: Row) => (
          <article key={p.actor}>
            <strong>
              {p.actor} · {p.enabled ? "habilitado" : "desligado"}
            </strong>
            <p>
              Concluídas · QA com recibo {p.external} · locais {p.local} ·
              simuladas {p.offline} · sem prova {p.unclassified}
            </p>
            <p>
              Em execução {p.running} · aprovação pendente {p.waiting} ·
              vencidas {p.overdue} · falhas {p.failed}
            </p>
            <p>
              {p.entries} registros hoje · estimado {usd(p.estimate)} ·
              reservado {usd(p.held)} · teto do perfil {usd(p.cap)}
            </p>
            {p.alerts.map((a: string) => (
              <small key={a}>{a}</small>
            ))}
          </article>
        ))}
      </div>
    </details>
  );
}
export function ServicePanel({ api, blocked, read }: Row) {
  const [data, set] = useState<Row>(),
    [busy, wait] = useState(false),
    [notice, tell] = useState(""),
    [key, select] = useState("intake"),
    [tone, voice] = useState("direct");
  const pending = useRef(false);
  const current = data?.guides.find((g: Row) => g.key === key);
  function change(g: Row) {
    select(g.key);
    voice(g.saved?.voice ?? "direct");
  }
  async function load(action?: "save" | "archive") {
    if (pending.current) return;
    pending.current = true;
    wait(true);
    tell("");
    try {
      if (action && current && data)
        await api("service-plan", {
          edition: data.edition,
          id: crypto.randomUUID(),
          topic: key,
          voice: action === "archive" ? null : tone,
          action,
          version: current.version,
        });
      const next = await api("service-plan");
      if (
        next?.edition !== 1 ||
        next.verdict !== "NO-GO" ||
        next.transaction !== false ||
        next.send !== false ||
        next.publication !== false ||
        !Array.isArray(next.guides) ||
        !next.report?.profiles
      )
        throw Error();
      const g = next.guides.find((x: Row) => x.key === key);
      if (!g) throw Error();
      set(next);
      change(g);
      if (action)
        tell(
          action === "save"
            ? "Versão privada registrada. Nenhum envio."
            : "Rascunho arquivado. Histórico preservado.",
        );
    } catch {
      set(undefined);
      tell(
        "Consulta ou registro indisponível. Reabra o plano e confira a versão antes de repetir.",
      );
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  return (
    <section className="service-plan" aria-busy={busy}>
      <div className="line">
        <h2>
          <ClipboardList size={18} />
          Atendimento e incidentes
        </h2>
        <button disabled={busy} onClick={() => load()}>
          {data ? "Atualizar plano" : "Abrir plano privado"}
        </button>
      </div>
      <p role="status">{notice}</p>
      {data && current && (
        <>
          <small>QA · RASCUNHO · NO-GO · {when(data.asOf)}</small>
          <p>
            Roteiros internos por regras, sem pedido vinculado, execução de
            modelo ou envio. Identificação fiscal, base de tratamento,
            consentimento aplicável e canal de atendimento pendentes.
          </p>
          <div className="svc-grid">
            <nav aria-label="Roteiros de atendimento">
              {data.guides.map((g: Row) => (
                <button
                  key={g.key}
                  disabled={busy}
                  aria-pressed={g.key === key}
                  onClick={() => change(g)}
                >
                  {g.title}
                  {g.saved ? " · v" + g.version : ""}
                </button>
              ))}
            </nav>
            <div aria-live="polite">
              <h3>{current.title}</h3>
              <div className="proc-note">
                <b>SENTINEL · bloqueio</b>
                <p>{current.risk}</p>
              </div>
              <p>
                <b>NEXUS · encaminhar à revisão humana</b>
              </p>
              <p>{current.next}</p>
              <p>{current.needs}</p>
              <ol className="svc-steps">
                {current.steps.map((step: Row) => (
                  <li key={step.title}>
                    <b>
                      {step.actor} · {step.title}
                    </b>
                    <small>
                      {step.enabled ? "Perfil habilitado" : "Perfil desligado"}{" "}
                      · provas N/D
                    </small>
                    <ul>
                      {step.proof.map((p: string) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                    <p>{step.stop}</p>
                    <small>
                      {step.readAt
                        ? "Leitura do procedimento em " +
                          when(step.readAt) +
                          ". Sem aceite do caso."
                        : "Procedimento sem revisão vigente."}
                    </small>
                  </li>
                ))}
              </ol>
              <div className="svc-copy">
                <b>Minuta de política · revisão jurídica pendente</b>
                <p>{current.policy}</p>
                <label>
                  IRIS · modelo de atendimento
                  <select
                    value={tone}
                    disabled={busy}
                    onChange={(e) => voice(e.target.value)}
                  >
                    <option value="direct">Direto</option>
                    <option value="warm">Acolhedor</option>
                  </select>
                </label>
                <blockquote>{current.copies[tone]}</blockquote>
                <small>
                  Edição {data.edition} ·{" "}
                  {current.saved
                    ? "v" +
                      current.version +
                      " registrada em " +
                      when(current.saved.at)
                    : current.version
                      ? "Arquivado · v" + current.version
                      : "Sem versão salva"}
                </small>
                {(blocked || data.blocked) && (
                  <small>
                    Gravação bloqueada pela pausa ou agenda. Consulta e
                    arquivamento disponíveis ao titular.
                  </small>
                )}
                <div className="svc-buttons">
                  <button
                    disabled={
                      busy ||
                      read ||
                      blocked ||
                      data.blocked ||
                      tone === current.saved?.voice ||
                      current.version >= 39
                    }
                    onClick={() => load("save")}
                  >
                    <ShieldCheck size={16} />
                    Guardar rascunho
                  </button>
                  {current.saved && (
                    <button
                      disabled={busy || read}
                      onClick={() => load("archive")}
                    >
                      Arquivar versão salva
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          <Workload report={data.report} />
        </>
      )}
    </section>
  );
}

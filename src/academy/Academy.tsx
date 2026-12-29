import { useState } from "react";
import { GraduationCap, Play, RotateCcw } from "lucide-react";
import { profiles, people } from "../team";
import { cues, edition, type Actor } from "../agents/skills";
import { cards, cases, practice, criteria } from "./practice";
import { actions, reasons, type Decision } from "./rules";
import { recent } from "./receipt";
import type { Row } from "../core";
import "./academy.css";

const actors = people as Actor[];
const explain = ([a, r, o]: Decision) =>
  [actions[a], reasons[r], o].join(" · ");
type Reports = Partial<Record<Actor, ReturnType<typeof practice>>>;
export default function Academy({
  tasks,
  initial,
}: {
  tasks: Row[];
  initial: string;
}) {
  const [active, pick] = useState<Actor>(
    Object.hasOwn(cues, initial) ? (initial as Actor) : "NEXUS",
  );
  const [reports, set] = useState<Reports>({});
  const card = cards[active],
    report = reports[active],
    receipt = recent(tasks, active);
  const scored = Object.values(reports);
  const total = scored.reduce((n, r) => n + r.trials.length, 0);
  const passed = scored.reduce((n, r) => n + r.passed, 0);
  return (
    <section className="academy" aria-label="Academia de agentes">
      <div className="academyHead">
        <div>
          <small>
            <GraduationCap size={17} /> PRÁTICA OFFLINE · v{edition}
          </small>
          <h2>Academia de agentes</h2>
          <p>
            Casos sintéticos avaliam regras locais. Sem chamada de IA, ajuste de
            pesos ou autorização comercial.
          </p>
        </div>
        <div className="academyActions">
          <button
            className="primary"
            onClick={() =>
              set(Object.fromEntries(actors.map((a) => [a, practice(a)])))
            }
          >
            <Play size={15} />
            Avaliar os dez perfis
          </button>
          <button disabled={!total} onClick={() => set({})}>
            <RotateCcw size={14} />
            Limpar resultados locais
          </button>
        </div>
      </div>
      <div className="academyProgress" role="status">
        {total ? (
          <strong>
            {passed} de {total} casos conformes · {scored.length} de{" "}
            {actors.length} perfis avaliados
          </strong>
        ) : (
          "Nenhum exercício executado nesta aba."
        )}
        <span>NO-GO comercial · resultados temporários</span>
      </div>
      <div className="academyLayout">
        <div
          className="academyList"
          role="group"
          aria-label="Perfis de prática"
        >
          {actors.map((a) => (
            <button key={a} aria-pressed={active === a} onClick={() => pick(a)}>
              {a}
              <span>
                {reports[a] ? reports[a]!.passed + "/" + cases[a].length : "—"}
              </span>
            </button>
          ))}
        </div>
        <div className="academyCard" key={active}>
          <div className="line">
            <h3>
              {active} · {profiles[active][0]}
            </h3>
            <button
              onClick={() => set({ ...reports, [active]: practice(active) })}
            >
              Praticar com {active}
            </button>
          </div>
          <p className="academyCue">{cues[active]}</p>
          <ol>
            {card.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="academyPair">
            <div>
              <strong>Conduta esperada</strong>
              <p>{card.good}</p>
            </div>
            <div>
              <strong>Recusar</strong>
              <p>{card.bad}</p>
            </div>
          </div>
          <div className="academyReceipt">
            <b>Motor · v{edition}</b>
            <p>
              {receipt
                ? (receipt.external
                    ? "Resposta externa registrada em QA"
                    : "Resposta interceptada offline") +
                  " · " +
                  receipt.mode +
                  " · " +
                  new Date(receipt.at).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  }) +
                  " BRT"
                : "Resposta externa com esta versão não comprovada nas tarefas carregadas."}
            </p>
            <small>
              Até 40 tarefas recentes. A prática não avalia a qualidade da
              resposta do modelo e não altera esse histórico.
            </small>
          </div>
          <h4>
            {cases[active].length} exercícios ·{" "}
            {report ? report.mode : "aguardando prática"}
          </h4>
          <p>
            Critérios obrigatórios · {criteria.join(" · ")}. Qualquer
            divergência reprova o caso.
          </p>
          {cases[active].map(([label], i) => {
            const t = report?.trials[i];
            return t ? (
              <details key={label}>
                <summary>
                  {label}
                  <span className={t.pass ? "" : "neg"}>
                    {t.pass ? "Conforme" : "Rever"}
                  </span>
                </summary>
                <p>{explain(t.result)}</p>
                {!t.pass && <p>Esperado · {explain(t.expected)}</p>}
                <small>
                  {criteria
                    .map((c, j) => c + (t.checks[j] ? " ✓" : " ✗"))
                    .join(" · ")}
                </small>
              </details>
            ) : (
              <div key={label} className="academyPending">
                {label}
              </div>
            );
          })}
        </div>
      </div>
      <small>
        05.08, 08.02, 08.04 e 11.04 dependem de Eduardo. Etapa fiscal 06
        bloqueada até validação. Sair da aba descarta a prática.
      </small>
    </section>
  );
}

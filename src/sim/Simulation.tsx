import React, { useState, useEffect, useRef } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Download,
  Pause,
  Play,
  RotateCcw,
  Boxes,
  ScrollText,
  Users,
  Wallet,
  RefreshCw,
} from "lucide-react";
import {
  actions,
  limits,
  ownerOnly,
  projects,
  runId,
  scenarios,
  version,
  findScenario,
} from "./fixtures";
import {
  advance,
  control,
  finished,
  pending,
  init,
  options,
  report,
  type Run,
  type Command,
} from "./engine";
import {
  Audit,
  Depot,
  Finance,
  Operations,
  Overview,
  Select,
  Team,
  time,
  type Rejection,
} from "./Views";
import "./simulation.css";
type Props = {
  api?: (path: string, body?: Record<string, unknown>) => Promise<any>;
  paused?: boolean;
  onUnauthorized?: () => void;
};
type Info = {
  admin: boolean;
  authorized: boolean;
  state: Run | null;
  rejected: Rejection[];
  runs: { run: string; scenario: string; seq: number }[];
};
const titles = [
  "Visão geral",
  "Operação",
  "Financeiro",
  "Agentes",
  "Auditoria",
];
const icons = [Activity, Boxes, Wallet, Users, ScrollText];
const empty: Info = {
  admin: false,
  authorized: false,
  state: null,
  rejected: [],
  runs: [],
};
function download(s: Run) {
  const blob = new Blob([JSON.stringify(report(s), null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = s.project + "-" + s.run + ".json";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function Simulation({ api, paused, onUnauthorized }: Props) {
  const [project, P] = useState(projects[0]),
    [scenario, S] = useState(scenarios[0].id),
    [info, I] = useState<Info>(empty),
    [tab, T] = useState(0),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const memory = useRef(new Map<string, Run>()),
    lock = useRef(false);
  const s = info.state,
    def = findScenario(scenario)!,
    plan = s ? findScenario(s.scenario)! : def;
  const current = s ? options(s) : [],
    done = s && finished(s);
  const disabled = busy || !info.admin || !!error || paused;
  const next =
    Array.from({ length: limits.runs }, (_, i) => runId(i + 1)).find(
      (id) => !info.runs.some((x) => x.run === id),
    ) ?? "";
  const load = async (run = "", cmd?: Command | "start", p = project) => {
    if (lock.current) return;
    lock.current = true;
    B(true);
    E("");
    try {
      let view: Info;
      if (api) {
        const path = "sim?project=" + p + (run ? "&run=" + run : "");
        if (cmd)
          await api(
            path,
            cmd === "start"
              ? { op: "start", project: p, run, scenario, version }
              : { ...cmd },
          );
        view = await api(path);
      } else {
        const key = p + "/" + run;
        if (cmd === "start") memory.current.set(key, init(p, run, scenario));
        else if (cmd)
          memory.current.set(key, advance(memory.current.get(key)!, cmd, true));
        const runs = [...memory.current.values()]
          .filter((x) => x.project === p)
          .reverse()
          .map(({ run, seq, scenario }) => ({ run, seq, scenario }));
        view = {
          admin: true,
          authorized: true,
          state: memory.current.get(key) ?? null,
          runs,
          rejected: [],
        };
      }
      I(view);
      P(p);
      if (view.state) S(view.state.scenario);
      if (!cmd || cmd === "start") T(0);
    } catch (e) {
      if ((e as Error).message === "401") onUnauthorized?.();
      E(
        "A gravação ou leitura não pôde ser confirmada. Recarregue o histórico e confira a sequência.",
      );
    } finally {
      lock.current = false;
      B(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const title = s
    ? done
      ? "Cenário encerrado"
      : s.paused
        ? "Execução pausada"
        : s.interrupted
          ? "TITAN interrompido"
          : "Em simulação"
    : "Pronto para iniciar";
  const hint = s?.dead.length
    ? "Tentativas esgotadas. Caso retido para revisão."
    : s?.winner
      ? "Última unidade reservada por " + s.winner
      : done
        ? "Sequência encerrada. Confira as pendências em Operação."
        : current.length
          ? "Próxima etapa · " + actions[current[0].packet.kind]
          : s?.paused
            ? "Relógio parado. Retome quando desejar."
            : "Escolha um cenário e inicie uma execução isolada.";
  return (
    <div className="ds">
      <div className="d-top">
        <div>
          {api ? (
            <a href="#painel">
              <ArrowLeft size={16} />
              dropAI
            </a>
          ) : (
            <b>dropAI</b>
          )}
          <span>Laboratório de operações</span>
        </div>
        <strong>DEMO · {api ? "Painel" : "Memória local"}</strong>
      </div>
      <div className="d-main" role="main">
        <div className="d-flex">
          <div>
            <small className="d-accent">MISSÃO 009A / {version}</small>
            <h1>Central de simulação</h1>
          </div>
          <button disabled={!s || busy} onClick={() => s && download(s)}>
            <Download size={16} />
            Relatório DEMO
          </button>
        </div>
        <div className="d-filters">
          <Select
            label="Projeto"
            items={projects.map((p) => [p, p])}
            value={project}
            set={(p) => load("", undefined, p)}
            disabled={busy}
          />
          <Select
            label="Cenário para nova execução"
            items={scenarios.map((v, i) => [
              v.id,
              String(i + 1).padStart(2, "0") + " · " + v.name,
            ])}
            value={scenario}
            set={S}
            disabled={busy}
          />
          <Select
            label="Histórico da execução"
            items={[
              ["", "Nova execução"],
              ...info.runs.map((x) => [
                x.run,
                x.run + " · " + findScenario(x.scenario)!.name,
              ]),
            ]}
            value={s?.run || ""}
            set={(v) => load(v)}
            disabled={busy}
          />
          <button
            className="d-primary"
            disabled={disabled || info.runs.length >= limits.runs}
            onClick={() => load(next, "start")}
          >
            {s && s.scenario === scenario ? (
              <>
                <RotateCcw size={17} />
                Reiniciar
              </>
            ) : (
              <>
                <Play size={17} />
                Iniciar
              </>
            )}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {api && (
          <div className="d-flex">
            <small>
              {busy
                ? "Consultando…"
                : paused
                  ? "Interrupção geral ativa"
                  : !info.admin
                    ? "Somente leitura"
                    : "Administração local"}{" "}
              · {info.runs.length}/{limits.runs} execuções
            </small>
            <button disabled={busy} onClick={() => load(s?.run)}>
              <RefreshCw size={15} />
              Atualizar histórico
            </button>
          </div>
        )}
        {info.runs.length >= limits.runs && (
          <p role="alert">
            Limite de execuções deste projeto atingido. O histórico permanece
            disponível.
          </p>
        )}
        <div className="d-hero">
          <Depot />
          <div className="d-copy">
            <small>
              {s?.run || "DEMO"} &nbsp; / &nbsp; {title}
            </small>
            <h2>{plan.name}</h2>
            <p aria-live="polite">{hint}</p>
            <div className="d-flex">
              <b>{time(s?.hour ?? 0)}</b>
              <span>
                {s?.cursor ?? 0} de {plan.moves.length} etapas
              </span>
            </div>
            <progress
              aria-label="Etapas realizadas"
              max={plan.moves.length || 1}
              value={s?.cursor ?? 0}
            />
            <div className="d-actions">
              {s && (
                <>
                  {current.map((c) => (
                    <button
                      className="d-primary"
                      key={c.packet.order}
                      disabled={
                        disabled ||
                        (ownerOnly(c.packet.kind) && !info.authorized)
                      }
                      onClick={() => load(s.run, c)}
                    >
                      {current.length > 1
                        ? "Reservar " + c.packet.order.slice(-1)
                        : ownerOnly(c.packet.kind)
                          ? "Decisão DEMO"
                          : "Avançar"}
                      <ArrowRight size={16} />
                    </button>
                  ))}
                  {!done && (
                    <button
                      disabled={disabled || s.controls >= limits.controls}
                      onClick={() => load(s.run, control(s))}
                    >
                      {s.paused ? (
                        <>
                          <Play size={16} />
                          Retomar
                        </>
                      ) : (
                        <>
                          <Pause size={16} />
                          Pausar
                        </>
                      )}
                    </button>
                  )}
                  {done && (
                    <button onClick={() => T(4)}>
                      Ver auditoria <ScrollText size={16} />
                    </button>
                  )}
                </>
              )}
            </div>
            {current.some((c) => ownerOnly(c.packet.kind)) && (
              <p>
                {api
                  ? "Exige titular identificado para a decisão simulada."
                  : "Titular fictício apenas nesta prévia em memória."}
              </p>
            )}
          </div>
        </div>
        {s &&
          done &&
          pending(s).map((note) => (
            <p key={note} role="alert">
              {note}. Resultado provisório.
            </p>
          ))}
        <nav aria-label="Visões da simulação">
          {titles.map((n, i) => {
            const Icon = icons[i];
            return (
              <button key={n} aria-pressed={tab === i} onClick={() => T(i)}>
                <Icon size={17} />
                {n}
              </button>
            );
          })}
        </nav>
        <div key={(s?.run || "") + tab} className="d-view">
          {!s ? (
            <div className="d-panel">
              <h2>Ambiente fictício</h2>
              <p>
                Os 35 cenários avançam um evento por vez. Reiniciar cria outra
                execução e preserva as anteriores.{" "}
                {api
                  ? "O painel guarda a trilha isolada."
                  : "Fechar o arquivo descarta a memória. Exporte o relatório para guardar uma cópia."}
              </p>
            </div>
          ) : tab === 0 ? (
            <Overview s={s} />
          ) : tab === 1 ? (
            <Operations s={s} />
          ) : tab === 2 ? (
            <Finance s={s} />
          ) : tab === 3 ? (
            <Team s={s} />
          ) : (
            <Audit s={s} rejected={info.rejected} />
          )}
        </div>
        <p>
          DEMO · Empresa, valores e identidades fictícios. Sem IA remota,
          pedidos reais, envios ou pagamentos. Encerrar o roteiro não resolve
          pendências automaticamente.
        </p>
      </div>
      <div className="d-seal">DEMO · SIMULAÇÃO LOCAL · SEM EFEITOS REAIS</div>
    </div>
  );
}

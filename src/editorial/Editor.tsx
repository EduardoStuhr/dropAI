import { LaunchPanel } from "./LaunchPanel";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  Clapperboard,
  Layers,
  LockKeyhole,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { Row } from "../core";
import { directions, faces, palettes, type Draft } from "../atelier/options";
import {
  brDay,
  formats,
  focus,
  framing,
  finish,
  experiment,
  outline,
  type Plan,
} from "./plan";
import "./editor.css";
const stamp = (n: number) =>
  new Date(n).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const dayLabel = (s: string) => s.split("-").reverse().join("/");
const fresh: Plan = {
  format: "feed",
  focus: "shape",
  framing: "wide",
  finish: "cut",
  experiment: "none",
};
const fields = {
  format: "Formato",
  focus: "Direção do roteiro",
  framing: "Enquadramento",
  finish: "Transição",
  experiment: "Variável A/B",
};
function Picker({
  k,
  values,
  p,
  edit,
}: {
  k: keyof Plan;
  values: Record<string, any>;
  p: Plan;
  edit: (p: Plan) => void;
}) {
  return (
    <label>
      {fields[k]}
      <select
        aria-label={fields[k]}
        value={p[k]}
        onChange={(e) => {
          const next = { ...p, [k]: e.target.value };
          if (!formats[next.format].seconds) {
            next.finish = "cut";
            if (next.experiment === "ending") next.experiment = "none";
          }
          edit(next);
        }}
      >
        {Object.entries(values).map(([id, label]) => (
          <option key={id} value={id}>
            {typeof label === "string"
              ? label
              : label.name + " · " + label.shape}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Editor({ api, read, paused, nav }: Row) {
  const [state, set] = useState<Row>(),
    [entry, select] = useState<Row>(),
    [p, change] = useState<Plan>(fresh),
    [day, date] = useState(""),
    [filter, filterBy] = useState(""),
    [editing, edit] = useState(true);
  const [rights, R] = useState(false),
    [privacy, P] = useState(false),
    [share, S] = useState(false),
    [link, L] = useState(false),
    [err, warn] = useState(""),
    [busy, work] = useState(false),
    [now, clock] = useState(Date.now);
  function open(r?: Row, modify = false) {
    select(r);
    edit(!r || modify);
    R(false);
    P(false);
    S(false);
    L(!!r?.style);
    date(r?.day ?? "");
    change(
      r
        ? {
            format: r.format,
            focus: r.focus,
            framing: r.framing,
            finish: r.finish,
            experiment: r.experiment,
          }
        : fresh,
    );
  }
  async function load(plan?: string) {
    try {
      const data = await api("editorial");
      set(data);
      open(data.list.find((x: Row) => x.plan === plan) ?? data.list[0]);
      clock(Date.now());
    } catch {
      set(undefined);
      warn(
        "Agenda indisponível. Verifique sua sessão e o acesso do titular em QA.",
      );
    }
  }
  useEffect(() => {
    load();
    const timer = setInterval(() => clock(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  async function save(decision?: string) {
    if (busy || read) return;
    if (
      decision &&
      !confirm(
        decision === "approve"
          ? "Aprovar somente a estrutura desta versão? Nenhum envio ou gasto será iniciado."
          : decision === "reject"
            ? "Reprovar a estrutura atual?"
            : "Revogar a revisão e o uso conceitual desta versão?",
      )
    )
      return;
    const id = crypto.randomUUID(),
      plan = entry?.plan ?? id,
      version = entry?.version ?? 0,
      yes = decision === "approve";
    const b = decision
      ? {
          op: "decide",
          id,
          plan,
          version,
          decision,
          rights: yes && rights,
          privacy: yes && privacy,
          share: yes && share,
        }
      : {
          op: "save",
          id,
          plan,
          version,
          style: link ? state?.style?.version : null,
          day,
          ...p,
        };
    work(true);
    warn("");
    try {
      await api("editorial", b);
      filterBy("");
      await load(plan);
    } catch {
      warn(
        "Gravação não confirmada. Atualize a agenda antes de revisar ou tentar novamente.",
      );
    } finally {
      work(false);
    }
  }
  const reload = (
    <button
      disabled={busy}
      onClick={() => {
        warn("");
        load(entry?.plan);
      }}
    >
      <RefreshCw size={14} />
      Atualizar agenda
    </button>
  );
  if (!state)
    return (
      <section>
        <p role="status">{err || "Conferindo agenda privada…"}</p>
        {reload}
      </section>
    );
  const style = state.style as (Draft & { version: number }) | null;
  const linked = style && link && (editing || style.version === entry?.style);
  const rows = state.list
    .filter((x: Row) => !filter || x.day === filter)
    .sort((a: Row, b: Row) => a.day.localeCompare(b.day));
  const format = formats[p.format],
    scene = outline(p);
  const status = (x: Row) =>
    now >= x.expires && !["Revogado", "Reprovado"].includes(x.status)
      ? "Prazo encerrado"
      : x.status;
  const blocked = busy || read || paused || !!err;
  return (
    <div className="ed">
      <section className="ed-top">
        <div>
          <b>
            <LockKeyhole size={14} /> PLANEJAMENTO PRIVADO
          </b>
          <h2>Agenda editorial</h2>
          <p>
            Datas para revisão interna em Brasília. Sem disparo, mídia ou
            agendamento externo.
          </p>
        </div>
        <div className="row">
          {reload}
          <button className="primary" disabled={busy} onClick={() => open()}>
            <Plus size={15} />
            Novo briefing
          </button>
        </div>
      </section>
      {err && (
        <p role="alert" className="neg">
          {err}
        </p>
      )}
      {paused && (
        <p role="status">
          Pausa ativa. Apenas consulta e revogação estão disponíveis.
        </p>
      )}
      <LaunchPanel key={state.launch?.asOf} value={state.launch} now={now} />
      <div className="ed-grid">
        <section className="ed-agenda">
          <h2>
            <CalendarDays size={17} />
            Planejamento
          </h2>
          <label>
            Filtrar por data
            <input
              type="date"
              value={filter}
              onChange={(e) => filterBy(e.target.value)}
            />
          </label>
          {filter && (
            <button onClick={() => filterBy("")}>Limpar filtro</button>
          )}
          {!rows.length && (
            <p>
              {filter
                ? "Nenhum briefing nesta data."
                : "Agenda vazia. Selecione uma data para começar."}
            </p>
          )}
          {rows.map((r: Row) => (
            <button
              key={r.id}
              disabled={busy}
              aria-pressed={entry?.id === r.id}
              onClick={() => open(r)}
            >
              <strong>
                {dayLabel(r.day)} · v{r.version}
              </strong>
              <span>
                {formats[r.format as keyof typeof formats].name} ·{" "}
                {focus[r.focus as keyof typeof focus]}
              </span>
              <small>{status(r)}</small>
            </button>
          ))}
        </section>
        <div className="ed-stack">
          <section>
            <div className="line">
              <h2>
                <Layers size={17} />
                {editing
                  ? entry
                    ? "Nova versão"
                    : "Novo plano"
                  : format.name + " · v" + entry?.version}
              </h2>
              <span className="ed-tag">
                {editing ? "Rascunho" : status(entry!)}
              </span>
            </div>
            {editing ? (
              <>
                <fieldset disabled={busy || read} className="ed-form">
                  <label>
                    Data de revisão
                    <input
                      type="date"
                      value={day}
                      min={brDay(now)}
                      onChange={(e) => date(e.target.value)}
                    />
                  </label>
                  <Picker k="format" values={formats} p={p} edit={change} />
                  <Picker k="focus" values={focus} p={p} edit={change} />
                  <Picker k="framing" values={framing} p={p} edit={change} />
                  {scene.video && (
                    <Picker k="finish" values={finish} p={p} edit={change} />
                  )}
                  <Picker
                    k="experiment"
                    values={
                      scene.video
                        ? experiment
                        : { none: experiment.none, frame: experiment.frame }
                    }
                    p={p}
                    edit={change}
                  />
                </fieldset>
                {style ? (
                  <label className="ed-check">
                    <input
                      type="checkbox"
                      checked={link}
                      onChange={(e) => L(e.target.checked)}
                    />
                    Vincular estilo consentido v{style.version}
                  </label>
                ) : (
                  <p>
                    Sem estilo consentido. Salve a estrutura sozinha ou{" "}
                    <button onClick={() => nav(18)}>
                      Abrir estúdio privado
                    </button>
                  </p>
                )}
              </>
            ) : (
              <p>
                {dayLabel(day)} · {format.name} · {focus[p.focus]} · origem
                interna do titular
              </p>
            )}
            {linked && style && (
              <div className="ed-style">
                <i data-palette={style.palette} />
                {directions[style.direction]} · {palettes[style.palette]} ·{" "}
                {faces[style.face]} · v{style.version}
              </div>
            )}
            <div className="row">
              {editing ? (
                <>
                  <button
                    className="primary"
                    disabled={
                      blocked || !day || day < brDay(now) || (link && !style)
                    }
                    onClick={() => save()}
                  >
                    Salvar rascunho
                  </button>
                  {entry && (
                    <button onClick={() => open(entry)}>Cancelar edição</button>
                  )}
                </>
              ) : (
                <button
                  disabled={busy || read}
                  onClick={() => open(entry, true)}
                >
                  Editar como nova versão
                </button>
              )}
            </div>
            <small>
              Uma nova versão requer nova revisão e novo consentimento.
            </small>
          </section>
          <section>
            <div className="line">
              <h2>
                <Clapperboard size={17} />
                Roteiro de {scene.video ? "vídeo" : "imagem"}
              </h2>
              <b>
                {format.shape} {scene.video && "· " + format.seconds + " s"}
              </b>
            </div>
            <p>
              Estrutura conceitual · sem produto, locução, trilha ou
              renderização.
            </p>
            <div className="ed-script">
              {scene.steps.map((x) => (
                <div key={x.label}>
                  <small>{x.label}</small>
                  {x.note}
                </div>
              ))}
            </div>
            <h3>Plano A/B</h3>
            {scene.pair ? (
              <>
                <p>
                  {scene.hypothesis} Apenas{" "}
                  {experiment[p.experiment].toLocaleLowerCase()} varia. Demais
                  condições fixas.
                </p>
                <div className="row">
                  {scene.pair.map((x, i) => (
                    <span className="ed-tag" key={x}>
                      {i ? "B" : "A"} · {x}
                    </span>
                  ))}
                </div>
                <p>
                  Métrica proposta · {scene.metric}. Definir amostra, janela e
                  efeito mínimo antes de qualquer teste. Sem dados comparáveis,
                  sem vencedor.
                </p>
              </>
            ) : (
              <p>Sem teste planejado.</p>
            )}
          </section>
          {!editing && entry && (
            <section>
              <h2>
                <ShieldCheck size={17} />
                Revisão interna
              </h2>
              <p>
                Salvo em {stamp(entry.at)} BRT
                {entry.decided
                  ? " · decisão do titular em " + stamp(entry.decided) + " BRT"
                  : ""}
                .
              </p>
              {status(entry) === "Em revisão" ? (
                <>
                  <label className="ed-check">
                    <input
                      type="checkbox"
                      checked={rights}
                      onChange={(e) => R(e.target.checked)}
                    />
                    Conferi a origem interna e a ausência de material de
                    terceiros.
                  </label>
                  <label className="ed-check">
                    <input
                      type="checkbox"
                      checked={privacy}
                      onChange={(e) => P(e.target.checked)}
                    />
                    Conferi que a estrutura não contém dados pessoais nem
                    segmentação.
                  </label>
                  {linked && (
                    <label className="ed-check">
                      <input
                        type="checkbox"
                        checked={share}
                        onChange={(e) => S(e.target.checked)}
                      />
                      Permitir este briefing como conceito para ORION, PIXEL e
                      VISION em Assistida autorizada.
                    </label>
                  )}
                  <div className="row">
                    <button
                      className="primary"
                      disabled={blocked || !rights || !privacy}
                      onClick={() => save("approve")}
                    >
                      Aprovar estrutura
                    </button>
                    <button disabled={blocked} onClick={() => save("reject")}>
                      Reprovar briefing
                    </button>
                  </div>
                </>
              ) : (
                <p>
                  {entry.active && now < entry.expires
                    ? "Uso conceitual permitido até o fim da data de revisão."
                    : "Sem compartilhamento ativo para este briefing."}
                </p>
              )}
              {entry.decision === "approve" && (
                <button
                  className="stop"
                  disabled={read || busy}
                  onClick={() => save("revoke")}
                >
                  Revogar aprovação
                </button>
              )}
              <small>
                Somente o último rascunho salvo na agenda pode ser usado pelos
                agentes. A autorização expira com a data ou mudança de estilo.
              </small>
            </section>
          )}
        </div>
      </div>
      <section>
        <h2>Evidências e limites</h2>
        <p>
          Público, alegação, promoção, preço e referência de desempenho · N/D.
          Faltam fontes aprovadas para esses usos.
        </p>
        <p>
          Direitos de mídia, consentimento de audiência e mensuração pendentes.
          Resultados, CTR e CAC · N/D.
        </p>
        <div className="row">
          <button disabled>Gerar mídia</button>
          <button disabled>Publicar</button>
          <button disabled>Ativar anúncio</button>
        </div>
      </section>
    </div>
  );
}

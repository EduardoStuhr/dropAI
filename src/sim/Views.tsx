import React, { useState } from "react";
import {
  PackageOpen,
  Boxes,
  Truck,
  Wallet,
  Workflow,
  Clock3,
  TriangleAlert,
} from "lucide-react";
import {
  actions,
  actors,
  fixture as f,
  findScenario,
  version,
} from "./fixtures";
import { balance, type Run } from "./engine";
import { accounts, summarize } from "./ledger";

export const brl = (v: number) =>
  (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const time = (hour: number) =>
  "D" +
  (1 + Math.floor(hour / 24)) +
  " · " +
  String(hour % 24).padStart(2, "0") +
  "h";
export type Rejection = { seq: number; reason: string; hour: number };
export function Select({
  label,
  items,
  value,
  set,
  disabled = false,
}: {
  label: string;
  items: string[][];
  value: string;
  set: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label>
      {label}
      <select
        disabled={disabled}
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {items.map(([v, name]) => (
          <option value={v} key={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
function List({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Depot() {
  return (
    <svg
      className="d-depot"
      role="img"
      aria-label="Ilustração de volumes fictícios numa esteira"
      viewBox="0 0 430 216"
      fill="none"
    >
      <defs>
        <pattern
          id="d-grid"
          width="54"
          height="30"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 0L54 30M0 30L54 0" stroke="#7afde5" strokeOpacity=".14" />
        </pattern>
        <linearGradient id="d-side">
          <stop stopColor="#187273" />
          <stop offset="1" stopColor="#122735" />
        </linearGradient>
      </defs>
      <path fill="url(#d-grid)" d="M0 0H430V216H0Z" />
      <path
        stroke="#56e0c4"
        strokeDasharray="4 6"
        d="M10 99 141 25 285 105 417 29M42 201 114 161 164 190 207 166"
      />
      <path
        d="M19 152 319 10 412 55V77L115 215 19 171Z"
        fill="url(#d-side)"
        stroke="#7ff2d0"
      />
      <path
        d="M19 152 319 10 412 55 115 198Z"
        fill="#183847"
        stroke="#7ff2d0"
        strokeWidth="2"
      />
      {Array.from({ length: 24 }, (_, i) => (
        <path
          key={i}
          d={"M" + (33 + 12 * i) + " " + (151 - 5.7 * i) + "l81 39"}
          stroke="#496971"
          strokeWidth="6"
          strokeLinecap="round"
        />
      ))}
      {[0, 1, 2].map((n) => (
        <g
          key={n}
          transform={"translate(" + (65 + n * 98) + " " + (103 - n * 43) + ")"}
        >
          <path
            d="M0 27 45 4 92 27 47 50Z"
            fill={n === 1 ? "#fff2d5" : "#baf9e1"}
          />
          <path
            d="M0 27 47 50V99L0 74Z"
            fill={n === 1 ? "#f9b963" : "#4cd7b5"}
          />
          <path
            d="M47 50 92 27V74L47 99Z"
            fill={n === 1 ? "#ce7740" : "#259993"}
          />
          <path
            d="M19 17 65 40V57L77 51V34L31 11Z"
            fill="#173947"
            opacity=".7"
          />
          <path d="M8 45 33 58V72L8 59Z" fill="#f0fff9" />
          <path d="M12 50l16 8m-16-4 12 6" stroke="#162835" strokeWidth="2" />
        </g>
      ))}
      <circle cx="112" cy="41" r="16" fill="#56ecc4" />
      <path d="m104 41 6 5 10-11" stroke="#123541" strokeWidth="4" />
    </svg>
  );
}
export function Overview({ s }: { s: Run }) {
  const summary = summarize(s.lines),
    o = s.orders.at(-1);
  const progress = findScenario(s.scenario)!.moves;
  return (
    <>
      <div className="d-metrics">
        {(
          [
            [PackageOpen, "Pedidos", s.orders.length],
            [Wallet, "Saldo de caixa", brl(summary.cash)],
            [Workflow, "Resultado simulado", brl(summary.profit)],
            [
              Boxes,
              "Unidades livres",
              s.stock.available + " / " + s.stock.initial,
            ],
          ] as const
        ).map(([Icon, n, v]) => (
          <div key={n}>
            <small>
              <Icon size={17} />
              {n}
            </small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="d-pair">
        <div className="d-panel">
          <h2>
            <Truck />
            Fluxo da execução
          </h2>
          {!progress.length && <p>Sem pedidos neste cenário.</p>}
          <ol className="d-track">
            {progress.map((m, i) => {
              const event = s.events.filter(
                (v) => !["pause", "resume"].includes(v.packet.kind),
              )[i];
              return (
                <li
                  key={i}
                  className={
                    event
                      ? event.status === "Aplicado"
                        ? "done"
                        : "warn"
                      : i === s.cursor
                        ? "now"
                        : ""
                  }
                >
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <b>{actions[event?.packet.kind ?? m.kind]}</b>
                  <small>
                    {event
                      ? time(event.hour) + " • " + event.status
                      : i === s.cursor
                        ? "Próxima"
                        : "Pendente"}
                  </small>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="d-stack">
          <div className="d-panel">
            <h2>
              <Clock3 />
              Posição atual
            </h2>
            {o ? (
              <>
                <small>
                  {o.id} • {o.sku}
                </small>
                <h3>{o.state}</h3>
                <List
                  rows={[
                    ["Pagamento", o.pay],
                    ["Inventário", o.stock],
                    ["Entrega", o.delivery],
                    ["Saldo da captura", brl(balance(o))],
                  ]}
                />
              </>
            ) : (
              <p>
                A execução está vazia. Avance para registrar o primeiro evento
                disponível.
              </p>
            )}
          </div>
          <div className="d-panel">
            <h2>
              <TriangleAlert />
              SENTINEL
            </h2>
            <p>
              {s.events.filter((e) => e.note).at(-1)?.note ||
                "Nenhuma ocorrência sinalizada até esta etapa."}
            </p>
            <small>
              {s.dead.length} na fila de falhas · {s.tickets.length}{" "}
              atendimentos
            </small>
          </div>
        </div>
      </div>
    </>
  );
}
export function Operations({ s }: { s: Run }) {
  const [id, I] = useState("");
  const o = s.orders.find((x) => x.id === id) ?? s.orders[0],
    i = s.stock;
  return (
    <>
      <div className="d-flex">
        <h2>Pedidos e logística</h2>
        {o && (
          <Select
            label="Pedido"
            items={s.orders.map((x) => [x.id, x.id])}
            value={o.id}
            set={I}
          />
        )}
      </div>
      <div className="d-trio">
        {o ? (
          <>
            <div className="d-panel">
              <small>
                {o.id} · {o.sku}
              </small>
              <h3>{o.state}</h3>
              <List
                rows={[
                  ["Objeto", f.product],
                  ["Quantidade", o.qty],
                  ["Unitário", brl(o.unit)],
                  ["Desconto", brl(o.discount)],
                  ["Frete cobrado", brl(o.shipping)],
                  ["Total", brl(o.total)],
                  ["Reserva até", o.expires ? time(o.expires) : "—"],
                ]}
              />
            </div>
            <div className="d-panel">
              <h2>Pagamento e disputa</h2>
              <List
                rows={[
                  ["Gateway fictício", o.pay],
                  ["Capturado", brl(o.captured)],
                  ["Reembolsos", brl(o.refunded)],
                  ["Estorno", brl(o.chargedBack)],
                  ["Restante", brl(balance(o))],
                  [
                    "Disputa",
                    o.disputed
                      ? "Aberta"
                      : o.chargedBack
                        ? "Encerrada"
                        : "Nenhuma",
                  ],
                  ["Retorno", o.returned],
                ]}
              />
            </div>
            <div className="d-panel">
              <h2>Expedição</h2>
              <List
                rows={[
                  ["Situação", o.delivery],
                  ["Rota", o.tracking || "Não emitida"],
                  ["Despachos", o.sent],
                  ["Tentativas", o.attempts],
                  ["Perda em unidades", o.loss],
                  ["Unidades repostas", o.recovered],
                  ["Fornecedor", o.supplier],
                ]}
              />
            </div>
          </>
        ) : (
          <p>Nenhum pedido iniciado.</p>
        )}
        <div className="d-panel">
          <h2>Inventário do cenário</h2>
          <List
            rows={[
              ["Disponível", i.available],
              ["Reservado", i.reserved],
              ["Comprometido", i.committed],
              ["Em rota ou entregue", i.out],
              ["Em inspeção", i.inspection],
              ["Perdido", i.lost],
              ["Retorno apto acumulado", i.returned],
            ]}
          />
        </div>
        <div className="d-panel">
          <h2>{f.supplier}</h2>
          <List
            rows={[
              ["Local", f.location],
              ["Custo unitário", brl(f.cost)],
              ["Frete de envio", brl(f.outbound)],
              ["Prazo hipotético", f.leadHours + " h"],
              ["Política", f.policy],
              ["Reputação", f.reputation],
            ]}
          />
        </div>
        <div className="d-panel">
          <h2>Atendimento IRIS</h2>
          {!s.tickets.some((t) => t.order === o?.id) && (
            <p>Sem chamados deste pedido.</p>
          )}
          {s.tickets
            .filter((t) => t.order === o?.id)
            .map((t) => (
              <details key={t.id}>
                <summary>
                  {t.kind} · {t.priority}
                </summary>
                <p>{t.answer}</p>
                <small>
                  {t.id} / {t.event} · {t.status}
                </small>
              </details>
            ))}
        </div>
      </div>
    </>
  );
}
export function Finance({ s }: { s: Run }) {
  const [order, O] = useState(""),
    [day, D] = useState(""),
    [category, C] = useState("");
  const { cash, profit, sums, net } = summarize(s.lines, order, +day);
  const lines = summarize(s.lines, order, +day, category).list;
  return (
    <>
      <h2>APOLLO · razão em BRL</h2>
      <div className="d-filters">
        <Select
          label="Pedido"
          items={[["", "Todos"], ...s.orders.map((o) => [o.id, o.id])]}
          value={order}
          set={O}
        />
        <Select
          label="Dia lógico"
          items={[
            ["", "Período inteiro"],
            ...Array.from(new Set(s.events.map((e) => e.day))).map((day) => [
              String(day),
              "Dia " + day,
            ]),
          ]}
          value={day}
          set={D}
        />
        <Select
          label="Categoria das linhas"
          items={[["", "Todas"], ...Object.entries(accounts)]}
          value={category}
          set={C}
        />
      </div>
      <div className="d-metrics">
        {[
          ["Capturas", sums.capture],
          ["Receita efetiva", net],
          ["Fluxo de caixa", cash],
          ["Resultado", profit],
        ].map(([name, v]) => (
          <div key={name}>
            <small>{name}</small>
            <strong>{brl(Number(v))}</strong>
          </div>
        ))}
      </div>
      <p>
        Totais por período e pedido. A categoria filtra apenas os lançamentos.
        Receita reconhecida na captura por hipótese. Taxas e tributos fictícios.
        Perdas já estão no custo. Reposição após inspeção recupera valor sem
        devolver dinheiro ao caixa.
      </p>
      <div className="d-panel">
        <div className="d-ledger head">
          <b>Dia / evento</b>
          <b>Categoria</b>
          <b>Valor</b>
          <b>Caixa</b>
          <b>Resultado</b>
        </div>
        {!lines.length && <p>Sem lançamentos para o filtro.</p>}
        {lines.map((l) => (
          <div className="d-ledger" key={l.id}>
            <small>
              D{l.day} · {l.event} / {l.order}
            </small>
            <b>{accounts[l.category]}</b>
            {[l.amount, l.cash, l.profit].map((v, i) => (
              <span key={i}>
                <i>{["Valor", "Caixa", "Resultado"][i]}</i>
                {brl(v)}
              </span>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
export function Team({ s }: { s: Run }) {
  const [actor, A] = useState("");
  return (
    <>
      <h2>Dez perfis · tarefas locais</h2>
      <p>
        Rotinas determinísticas isoladas. Selecione um perfil para conferir suas
        decisões e dependências.
      </p>
      <div className="d-roster">
        {actors.map((name) => {
          const tasks = s.tasks.filter((t) => t.actor === name);
          return (
            <button
              key={name}
              aria-pressed={actor === name}
              onClick={() => A(actor === name ? "" : name)}
            >
              <b>{name}</b>
              <small>
                {tasks.length} · {tasks.at(-1)?.state || "Aguardando"}
              </small>
            </button>
          );
        })}
      </div>
      {!s.tasks.some((t) => !actor || t.actor === actor) && (
        <p>Sem tarefas neste filtro.</p>
      )}
      {[...s.tasks]
        .reverse()
        .filter((t) => !actor || t.actor === actor)
        .map((t) => (
          <div key={t.id} className="d-task">
            <b>{t.actor}</b>
            <span>{t.answer}</span>
            <small>
              {t.id} · {t.event} · {t.version}
              <br />
              Depende de {t.parent || "início"}
            </small>
          </div>
        ))}
    </>
  );
}
export function Audit({ s, rejected }: { s: Run; rejected: Rejection[] }) {
  const [filter, F] = useState("");
  const list = [...s.events]
    .reverse()
    .filter((e) => !filter || e.status === filter);
  return (
    <>
      <div className="d-flex">
        <h2>Eventos e auditoria</h2>
        <Select
          label="Resultado do evento"
          items={[
            ["", "Todos"],
            ...Array.from(new Set(s.events.map((e) => e.status))).map((k) => [
              k,
              k,
            ]),
          ]}
          value={filter}
          set={F}
        />
      </div>
      <p>
        {version} · {s.events.length} registros · {s.dead.length} na fila de
        falhas · {rejected.length} recusas HTTP registradas
      </p>
      {rejected.map((r, i) => (
        <p key={i}>
          #{r.seq} · {time(r.hour)} · {r.reason}
        </p>
      ))}
      {!list.length && <p>Sem eventos para este filtro.</p>}
      {list.map((e) => (
        <details className="d-panel" key={e.id}>
          <summary>
            {e.id} · {actions[e.packet.kind]} · {time(e.hour)} · {e.status}
          </summary>
          <p>{e.note || "Etapa aplicada."}</p>
          <List
            rows={[
              ["Pedido ou controle", e.packet.order],
              ["Origem", e.packet.source],
              ["Responsável fictício", e.reviewer],
              ["Versão", e.version],
              ["Chave", e.packet.key],
              ["Valor do evento", brl(e.packet.amount)],
              ["Tentativa", e.packet.attempt],
              ["Nova janela", e.nextHour ? time(e.nextHour) : "—"],
            ]}
          />
        </details>
      ))}
    </>
  );
}

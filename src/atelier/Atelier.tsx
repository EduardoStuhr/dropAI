import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Image as ImageIcon,
  LockKeyhole,
  Monitor,
  Palette,
  Smartphone,
  SquareDashed,
} from "lucide-react";
import { directions, faces, palettes, type Draft } from "./options";
import type { Row } from "../core";
import "./atelier.css";

const presets: Draft[] = [
  { direction: "editorial", face: "serif", palette: "clay" },
  { direction: "grid", face: "mono", palette: "ocean" },
  { direction: "organic", face: "sans", palette: "pine" },
];
const layouts = {
  Início: [
    "Mensagem de abertura",
    "Identidade e proposta de valor",
    "Destaques da coleção",
  ],
  Coleção: [
    "Título da coleção",
    "Critérios de organização",
    "Área de catálogo",
  ],
  Detalhe: [
    "Nome do produto",
    "Variante, preço e disponibilidade",
    "Descrição e cuidados",
  ],
  Ajuda: [
    "Como podemos ajudar?",
    "Canal oficial e horário",
    "Atendimento e devoluções",
  ],
  Políticas: [
    "Políticas da loja",
    "Privacidade e dados",
    "Termos, entrega e troca",
  ],
};
type View = keyof typeof layouts;
const checklist = [
  [
    "Identidade",
    "Confirmar titularidade da marca, domínio e licenças de tipografia e símbolo.",
  ],
  [
    "Catálogo",
    "Exigir parecer vigente, identidade de variante e preço verificável.",
  ],
  ["Imagens", "Conferir procedência, autorização de uso e texto alternativo."],
  [
    "Alegações",
    "Associar cada afirmação a uma evidência datada e à revisão de direitos.",
  ],
  ["Operação", "Validar estoque, serviço, prazos, devoluções e atendimento."],
  [
    "Políticas",
    "Revisar identificação do responsável, termos, privacidade e fiscal com profissionais.",
  ],
];
function Pattern({ direction }: Pick<Draft, "direction">) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 300 220"
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="300" height="220" fill="var(--tint)" />
      {direction === "editorial" ? (
        <>
          <path fill="var(--tone)" d="M25 220V124a118 118 0 0 1 236 0v96Z" />
          <circle cx="206" cy="83" r="56" fill="var(--paper)" />
          <path d="M0 220Q155 50 305 199V220Z" fill="var(--ink)" />
          {Array.from({ length: 11 }, (_, i) => (
            <path
              key={i}
              d={`M${85 + i * 7} 220Q${206 + i * 9} 120 312 ${174 + i * 7}`}
              fill="none"
              stroke="var(--paper)"
              opacity=".65"
            />
          ))}
        </>
      ) : direction === "grid" ? (
        <>
          {Array.from({ length: 16 }, (_, i) => (
            <g
              key={i}
              transform={`translate(${(i % 4) * 76},${Math.floor(i / 4) * 56})`}
            >
              <rect
                width="73"
                height="53"
                fill={i % 3 === 0 ? "var(--ink)" : "var(--tone)"}
              />
              <path
                d={i % 2 ? "M0 53L73 0V53Z" : "M0 0H73L0 53Z"}
                fill="var(--paper)"
                opacity=".88"
              />
            </g>
          ))}
        </>
      ) : (
        <>
          {Array.from({ length: 9 }, (_, i) => (
            <ellipse
              key={i}
              cx="150"
              cy="40"
              rx="44"
              ry="88"
              fill={i % 2 === 0 ? "var(--tone)" : "var(--ink)"}
              transform={`rotate(${i * 40} 150 110)`}
            />
          ))}
          <circle cx="150" cy="110" r="45" fill="var(--paper)" />
        </>
      )}
    </svg>
  );
}
function Layout({
  view,
  wordmark,
  draft,
}: {
  view: View;
  wordmark: string;
  draft: Draft;
}) {
  const [title, sub, caption] = layouts[view],
    help = view === "Ajuda" || view === "Políticas";
  return (
    <div
      className="atelier-sheet"
      data-direction={draft.direction}
      data-palette={draft.palette}
      data-face={draft.face}
    >
      <div className="at-mast">
        <b>{wordmark || "Nome da marca"}</b>
        <span>RASCUNHO</span>
      </div>
      <div className="at-hero">
        <div className="at-copy">
          <span>{view} / Estrutura</span>
          <strong>{title}</strong>
          <em>{sub} · pendente</em>
        </div>
        {view === "Detalhe" ? (
          <div className="at-placeholder">
            <ImageIcon size={32} />
            Imagem não fornecida
          </div>
        ) : help ? (
          <div className="at-placeholder">
            <SquareDashed />
            Conteúdo sob revisão
          </div>
        ) : (
          <div className="at-pattern">
            <Pattern direction={draft.direction} />
          </div>
        )}
      </div>
      <div className="at-caption">
        {caption}
        <ArrowUpRight size={19} />
      </div>
      <div className="at-blank">
        {help
          ? "Sem documento aprovado"
          : view === "Detalhe"
            ? "Sem ficha validada"
            : "Sem produtos elegíveis"}
      </div>
      <div className="at-bottom">
        Prévia privada <span>Sem publicação</span>
      </div>
    </div>
  );
}
export function Atelier({ api, read, paused }: Row) {
  const [draft, change] = useState<Draft>(presets[0]),
    [wordmark, setWordmark] = useState(""),
    [view, show] = useState<View>("Início"),
    [compact, size] = useState(false);
  const [state, set] = useState<Row>(),
    [busy, lock] = useState(false),
    [message, notice] = useState(""),
    [error, warn] = useState("");
  const [brief, share] = useState(false);
  const [now, tick] = useState(Date.now);
  const latest = state?.versions[0];
  function apply(x: Draft) {
    change({ direction: x.direction, palette: x.palette, face: x.face });
    notice("");
  }
  async function load() {
    try {
      const data = await api("atelier");
      set(data);
      share(data.versions[0]?.brief === 1);
      apply(data.versions[0] ?? presets[0]);
    } catch {
      set(undefined);
      warn("Estúdio indisponível. Confira o acesso do titular em QA.");
    }
  }
  useEffect(() => {
    load();
    const timer = setInterval(() => tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  async function save() {
    if (!state || read || paused || busy) return;
    lock(true);
    notice("");
    warn("");
    try {
      await api("atelier", {
        id: crypto.randomUUID(),
        version: latest?.version ?? 0,
        ...(brief ? { brief: true } : {}),
        ...draft,
      });
      await load();
      notice(
        "Direção, paleta e tipografia gravadas. Nenhuma aprovação comercial.",
      );
    } catch {
      warn("Versão não confirmada. Recarregue antes de editar outra versão.");
    } finally {
      lock(false);
    }
  }
  if (!state)
    return (
      <section>
        <p role="status">{error || "Abrindo estúdio privado…"}</p>
        {error && (
          <button
            onClick={() => {
              warn("");
              load();
            }}
          >
            Tentar novamente
          </button>
        )}
      </section>
    );
  return (
    <div className="atelier">
      <div className="line at-info">
        <b>
          <LockKeyhole size={14} /> RASCUNHO PRIVADO
        </b>
        <small>
          Marca e domínio sem aprovação ·{" "}
          {latest ? "Versão " + latest.version : "Sem versão salva"}
        </small>
      </div>
      <div className="at-editor">
        <section className="at-controls">
          <h2>
            <Palette size={18} />
            Direção visual
          </h2>
          <p>Escolha um ponto de partida para o layout.</p>
          <div className="at-directions">
            {presets.map((x) => (
              <button
                key={x.direction}
                aria-pressed={draft.direction === x.direction}
                onClick={() => apply(x)}
                data-palette={x.palette}
              >
                <Pattern direction={x.direction} />
                {directions[x.direction]}
              </button>
            ))}
          </div>
          <label>
            Nome em estudo
            <input
              maxLength={36}
              placeholder="Nome da marca"
              value={wordmark}
              autoComplete="off"
              onChange={(e) => setWordmark(e.target.value)}
            />
          </label>
          <small>
            Visível apenas nesta tela. O nome é descartado ao sair. Não inclua
            dados pessoais.
          </small>
          <label>
            Tipografia
            <select
              value={draft.face}
              onChange={(e) =>
                apply({ ...draft, face: e.target.value as Draft["face"] })
              }
            >
              {Object.entries(faces).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Paleta</legend>
            {Object.entries(palettes).map(([k, v]) => (
              <button
                data-palette={k}
                key={k}
                onClick={() =>
                  apply({ ...draft, palette: k as Draft["palette"] })
                }
                aria-pressed={draft.palette === k}
              >
                <i />
                {v}
                {draft.palette === k && <Check size={14} />}
              </button>
            ))}
          </fieldset>
          <label className="at-brief">
            <input
              type="checkbox"
              checked={brief}
              onChange={(e) => share(e.target.checked)}
            />
            Permitir estilo como rascunho para PIXEL e ORION
          </label>
          <small>
            Somente em análise assistida autorizada. Salvar não chama IA.
          </small>
          <button
            className="primary"
            disabled={read || busy || paused || !!error}
            onClick={save}
          >
            Salvar direção
          </button>
          {paused && (
            <p>Pausa ativa. Você pode experimentar o layout sem salvar.</p>
          )}
          {error && (
            <>
              <p role="alert">{error}</p>
              <button
                onClick={() => {
                  warn("");
                  load();
                }}
              >
                Recarregar versões
              </button>
            </>
          )}
          <p role="status">{message}</p>
          {latest && (
            <details>
              <summary>Histórico de estilos</summary>
              {state.versions.map(
                (r: Draft & { at: number; version: number }) => (
                  <button key={r.version} onClick={() => apply(r)}>
                    v{r.version} · {directions[r.direction]} ·{" "}
                    {new Date(r.at).toLocaleDateString("pt-BR")}{" "}
                    <ChevronRight size={15} />
                  </button>
                ),
              )}
              <small>
                Selecionar recupera o estilo para edição. Salvar cria uma
                versão.
              </small>
            </details>
          )}
        </section>
        <section className="at-preview">
          <div className="line">
            <h2>Prévia de layout</h2>
            <div className="row">
              {[false, true].map((x) => (
                <button
                  aria-label={x ? "Celular" : "Desktop"}
                  key={String(x)}
                  aria-pressed={compact === x}
                  onClick={() => size(x)}
                >
                  {x ? <Smartphone size={16} /> : <Monitor size={16} />}
                </button>
              ))}
            </div>
          </div>
          <div className="row at-switch">
            {(Object.keys(layouts) as View[]).map((k) => (
              <button key={k} onClick={() => show(k)} aria-pressed={view === k}>
                {k}
              </button>
            ))}
          </div>
          <div className={compact ? "at-paper narrow" : "at-paper"}>
            <Layout draft={draft} view={view} wordmark={wordmark} />
          </div>
          {state.available
            .filter((r: Row) => r.until > now)
            .map((r: Row) => (
              <p key={r.topic}>
                Referência interna em leitura · {r.topic} · revisão {r.version}{" "}
                · expira {new Date(r.until).toLocaleString("pt-BR")}
              </p>
            ))}
          <div className="line at-lock">
            <small>Conteúdo estrutural · sem conexão com a loja</small>
            <div className="row">
              <button disabled>Checkout</button>
              <button disabled>Publicar</button>
            </div>
          </div>
        </section>
      </div>
      <section>
        <h2>Requisitos de publicação</h2>
        <p>
          Sem liberação de produto, campanha ou loja. A edição visual não altera
          a matriz.
        </p>
        <div className="at-list">
          {checklist.map(([name, text]) => (
            <div key={name}>
              <strong>{name} · pendente</strong>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

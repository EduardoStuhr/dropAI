import { useState, useEffect } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw,
  Layers,
  Aperture,
  X,
  LockKeyhole,
} from "lucide-react";
import type { Row } from "../core";
import { brazilUFs, nationalMoney, nationalInput } from "./national";
import "./desk.css";
const time = (v: number) =>
  new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const money = (v: number, currency = "BRL") =>
  (v / 100).toLocaleString("pt-BR", { style: "currency", currency });
const blankNational = () => ({
  availability: "unknown",
  stockUnits: "",
  quoteUF: "",
  businessDays: "",
  freightCents: "",
  serviceFeeCents: "",
  packagingCents: "",
  invoiceFeeCents: "",
  subscriptionCents: "",
  invoiceRateBps: "",
  packaging: "unknown",
  invoice: "unknown",
});
type NationalForm = ReturnType<typeof blankNational>;
const blank = () => ({
  url: "",
  observed: "",
  price: "",
  mode: "analog",
  national: blankNational(),
});
function cents(v: string) {
  return /^\d{1,6}([.,]\d{1,2})?$/.test(v)
    ? Number(v.split(/[.,]/)[0]) * 100 +
        Number((v.split(/[.,]/)[1] || "").padEnd(2, "0"))
    : null;
}
const moneyField = (v: string) => (v === "" ? null : (cents(v) ?? NaN));
const intField = (v: string) =>
  v === "" ? null : /^\d{1,7}$/.test(v) ? Number(v) : NaN;
function serializeNational(n: NationalForm) {
  return nationalInput({
    availability: n.availability,
    stockUnits: intField(n.stockUnits),
    quoteUF: n.quoteUF || null,
    businessDays: intField(n.businessDays),
    freightCents: moneyField(n.freightCents),
    serviceFeeCents: moneyField(n.serviceFeeCents),
    packagingCents: moneyField(n.packagingCents),
    invoiceFeeCents: moneyField(n.invoiceFeeCents),
    subscriptionCents: moneyField(n.subscriptionCents),
    invoiceRateBps: moneyField(n.invoiceRateBps),
    packaging: n.packaging,
    invoice: n.invoice,
  });
}
function restoreNational(n: Row | undefined): NationalForm {
  if (!n) return blankNational();
  return {
    availability: n.availability,
    stockUnits: n.stockUnits == null ? "" : String(n.stockUnits),
    quoteUF: n.quoteUF ?? "",
    businessDays: n.businessDays == null ? "" : String(n.businessDays),
    freightCents:
      n.freightCents == null ? "" : (n.freightCents / 100).toFixed(2),
    serviceFeeCents:
      n.serviceFeeCents == null ? "" : (n.serviceFeeCents / 100).toFixed(2),
    packagingCents:
      n.packagingCents == null ? "" : (n.packagingCents / 100).toFixed(2),
    invoiceFeeCents:
      n.invoiceFeeCents == null ? "" : (n.invoiceFeeCents / 100).toFixed(2),
    subscriptionCents:
      n.subscriptionCents == null ? "" : (n.subscriptionCents / 100).toFixed(2),
    invoiceRateBps:
      n.invoiceRateBps == null ? "" : (n.invoiceRateBps / 100).toFixed(2),
    packaging: n.packaging,
    invoice: n.invoice,
  };
}
const amounts = {
  freightCents: "Frete anunciado para uma unidade (BRL)",
  serviceFeeCents: "Taxa por pedido de uma unidade (BRL)",
  packagingCents: "Embalagem por pedido (BRL)",
  invoiceFeeCents: "Valor informado de emissão de NF por pedido (BRL)",
  subscriptionCents: "Mensalidade anunciada (BRL, fora do subtotal)",
};
function NationalFields({
  n,
  disabled,
  onChange,
}: {
  n: NationalForm;
  disabled: boolean;
  onChange: (n: NationalForm) => void;
}) {
  const field = (k: keyof NationalForm, label: string) => (
    <label key={k}>
      {label}
      <input
        disabled={disabled}
        value={n[k]}
        inputMode={
          k === "stockUnits" || k === "businessDays" ? "numeric" : "decimal"
        }
        onChange={(e) => onChange({ ...n, [k]: e.target.value })}
      />
    </label>
  );
  const select = (
    k: keyof NationalForm,
    label: string,
    options: Record<string, string>,
  ) => (
    <label>
      {label}
      <select
        disabled={disabled}
        value={n[k]}
        onChange={(e) => onChange({ ...n, [k]: e.target.value })}
      >
        {Object.entries(options).map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset className="deskNational">
      <legend>Anúncio de fornecedor nacional · não confirmado</legend>
      <small>
        Campos vazios significam N/D. Zero somente se a fonte informou zero.
        Registre apenas um CEP público de referência na consulta externa, nunca
        um CEP ou endereço de cliente no diário. Aqui guardamos só a UF.
      </small>
      <div className="deskNationalGrid">
        {select("availability", "Disponibilidade anunciada", {
          unknown: "N/D",
          announced: "Disponível no anúncio",
          unavailable: "Indisponível no anúncio",
        })}
        {field("stockUnits", "Unidades anunciadas")}
        <label>
          UF do CEP público consultado
          <select
            disabled={disabled}
            value={n.quoteUF}
            onChange={(e) => onChange({ ...n, quoteUF: e.target.value })}
          >
            <option value="">Sem consulta postal</option>
            {brazilUFs.map((uf) => (
              <option key={uf}>{uf}</option>
            ))}
          </select>
        </label>
        {field("businessDays", "Prazo anunciado (dias úteis)")}
        {nationalMoney.map((k) => field(k, amounts[k]))}
        {field(
          "invoiceRateBps",
          "Taxa de emissão NF anunciada (%) sem base confirmada",
        )}
        {select("packaging", "Tipo de embalagem anunciado", {
          unknown: "N/D",
          neutral: "Neutra",
          other: "Outro",
        })}
        {select("invoice", "Emissor de NF anunciado", {
          unknown: "N/D",
          supplier: "Fornecedor",
          merchant: "Lojista",
        })}
      </div>
      <small>
        EAN, NCM, condições fiscais/contratuais e entrega pendentes. A taxa
        percentual não integra o subtotal sem valor absoluto observado.
        Mensalidade não é custo unitário.
      </small>
    </fieldset>
  );
}
function NationalRead({ r }: { r: Row }) {
  const n = r.national,
    s = r.nationalSummary;
  const amount = (v: number | null) => (v === null ? "N/D" : money(v));
  return (
    <div className="deskNationalResult">
      <small>
        Disponibilidade anunciada:{" "}
        {n.availability === "announced"
          ? "disponível"
          : n.availability === "unavailable"
            ? "indisponível"
            : "N/D"}{" "}
        · unidades anunciadas: {n.stockUnits ?? "N/D"}. Estoque não confirmado.
      </small>
      <small>
        Frete anunciado: {amount(n.freightCents)} · referência postal:{" "}
        {n.quoteUF ?? "N/D"} · prazo:{" "}
        {n.businessDays == null ? "N/D" : n.businessDays + " dias úteis"}.
      </small>
      <small>
        Taxa por pedido: {amount(n.serviceFeeCents)} · embalagem:{" "}
        {amount(n.packagingCents)} (
        {n.packaging === "neutral"
          ? "neutra anunciada"
          : n.packaging === "other"
            ? "outra anunciada"
            : "tipo N/D"}
        ) · emissão NF: {amount(n.invoiceFeeCents)} (
        {n.invoiceRateBps === null
          ? "percentual N/D"
          : (n.invoiceRateBps / 100).toLocaleString("pt-BR") +
            "% anunciado; base pendente"}
        ) · emissor anunciado:{" "}
        {n.invoice === "supplier"
          ? "fornecedor"
          : n.invoice === "merchant"
            ? "lojista"
            : "N/D"}
        .
      </small>
      <small>
        Mensalidade: {amount(n.subscriptionCents)} (fora do subtotal).
      </small>
      <b>Custo entregue parcial anunciado: {amount(s.partialDeliveredCents)}</b>
      <small>
        Não representa preço final, margem ou prova de entrega. Faltam:{" "}
        {s.missing.join(", ")}. EAN e NCM pendentes · NO-GO.
      </small>
    </div>
  );
}

const methods: Record<string, string> = {
  analog: "Varejo · página análoga",
  index: "Varejo · índice de busca",
  listing: "CJ · anúncio público em USD",
  national: "Nacional · anúncio C7 Drop ou Droyp em BRL",
  match: "Varejo · página para conferir equivalência",
};
const dateInput = (n: number) =>
  new Date(n - 3 * 3600000).toISOString().slice(0, 16);
function Cover() {
  return (
    <svg className="deskArt" viewBox="0 0 600 440" aria-hidden="true">
      <defs>
        <linearGradient id="iris11" x1="0" x2=".87" y1=".15" y2="1">
          <stop stopColor="#c8bdfa" />
          <stop offset=".55" stopColor="#9385ec" />
          <stop offset="1" stopColor="#6953d6" />
        </linearGradient>
        <pattern
          id="dots11"
          width="17"
          height="17"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="3" cy="3" r="1" fill="#6559a2" opacity=".44" />
        </pattern>
      </defs>
      <rect x="35" y="25" width="550" height="380" fill="url(#dots11)" />
      <ellipse
        cx="337"
        cy="352"
        rx="226"
        ry="44"
        fill="#cfcbc0"
        opacity=".45"
      />
      <g transform="translate(308 230) rotate(-23) skewX(13)">
        {Array.from({ length: 12 }, (_, i) => (
          <rect
            key={i}
            x="-185"
            y={-87 - i * 5}
            width="370"
            height="248"
            rx="35"
            fill={i === 11 ? "url(#iris11)" : "#d7d0fb"}
            stroke="#423681"
            strokeWidth="1.5"
          />
        ))}
        <path
          d="M-173 24h346M-65 -136v231"
          stroke="#ebe8ff"
          strokeWidth="1.8"
          fill="none"
        />
        <circle cx="57" cy="-56" r="57" fill="#e6ff86" />
        <circle cx="57" cy="-56" r="36" fill="#2a2940" />
      </g>
      <path
        d="M52 340 C-12 173 240 206 220 310 S375 448 515 277"
        stroke="#242433"
        fill="none"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path
        d="M50 337 C-12 171 240 204 220 308 S375 446 515 275"
        stroke="#555368"
        fill="none"
        strokeWidth="3"
      />
      <circle
        cx="52"
        cy="340"
        r="10"
        fill="#e6ff86"
        stroke="#242433"
        strokeWidth="4"
      />
    </svg>
  );
}
function Storefront({ list, openResearch }: Row) {
  const [selected, select] = useState(""),
    [view, setView] = useState("Início");
  const cards = list.filter(
    (p: Row) => p.card && p.card.validUntil > Date.now(),
  );
  const item = cards.find((p: Row) => p.sku === selected);
  return (
    <div className="deskStore">
      <div className="deskMast">
        <b>
          <Layers size={22} />
          Mesa <i>/</i> tech
        </b>
        <div>
          {["Início", "Coleção", "Ajuda"].map((x) => (
            <button
              key={x}
              aria-pressed={view === x}
              onClick={() => {
                select("");
                setView(x);
              }}
            >
              {x}
            </button>
          ))}
        </div>
      </div>
      {view === "Início" && (
        <div className="deskHero">
          <div>
            <small>CADERNO DE ESTÚDIO &nbsp; / &nbsp; 01</small>
            <h2>
              Uma pausa
              <br />
              na <em>mesa.</em>
            </h2>
            <p>Um olhar sobre o espaço entre cabos, telas e ideias.</p>
            <button onClick={() => setView("Coleção")}>
              Explorar coleção <ArrowDownRight size={18} />
            </button>
          </div>
          <div>
            <Cover />
            <small>COMPOSIÇÃO GRÁFICA · SEM PRODUTO</small>
          </div>
        </div>
      )}
      {view === "Ajuda" ? (
        <div className="deskPaper">
          <h2>Antes de abrir a loja</h2>
          <p>
            Atendimento, políticas de troca, entrega, privacidade e pagamentos
            aguardam definição e revisão. Não há pedidos nesta prévia.
          </p>
        </div>
      ) : (
        <div className="deskPaper">
          <small>SELEÇÃO PRIVADA &nbsp; / &nbsp; SHOPIFY</small>
          <h2>Em estudo</h2>
          {!cards.length ? (
            <>
              <p>
                Sem rascunhos vinculados e vigentes. A coleção recebe apenas
                produtos inativos conferidos no retrato da loja.
              </p>
              <button onClick={openResearch}>
                Abrir pesquisa <ArrowUpRight size={15} />
              </button>
            </>
          ) : (
            <div className="deskCards">
              {cards.map((p: Row) => (
                <button
                  key={p.sku}
                  aria-pressed={p.sku === selected}
                  onClick={() => select(p.sku)}
                >
                  <span>
                    <Aperture size={36} />
                    Imagem pendente
                  </span>
                  <b>{p.card.title}</b>
                  <small>{p.sku} · DRAFT</small>Ver ficha e brief ↗
                </button>
              ))}
            </div>
          )}
          {item && (
            <div className="deskSheet">
              <button aria-label="Fechar ficha" onClick={() => select("")}>
                <X size={15} />
              </button>
              <small>FICHA INTERNA / {item.sku}</small>
              <h2>{item.card.title}</h2>
              <p>
                Shopify · retrato de {time(item.card.at)}. Características
                físicas, disponibilidade e direitos de uso pendentes.
              </p>
              <b>Imagem · direção de captura</b>
              <p>
                Conferir a amostra com a variante {item.sku}. Registrar a peça
                inteira em fundo neutro, vista superior e lateral, sem
                acessórios não incluídos. Suspender até validar amostra e
                licença.
              </p>
              <b>Reel · roteiro de 15 segundos</b>
              <p>
                0–4 s · identificação da variante. 4–11 s · detalhe observável
                na amostra conferida, sem inferir função. 11–15 s · plano aberto
                da mesma peça. Sem trilha, oferta ou divulgação.
              </p>
            </div>
          )}
        </div>
      )}
      <div className="deskFoot">
        PRÉVIA PRIVADA · SEM COMPRA <span>Direção de arte / Kise Studios</span>
      </div>
    </div>
  );
}
export function Desk({ api, paused, read }: Row) {
  const [state, set] = useState<Row>(),
    [tab, choose] = useState("Vitrine privada"),
    [busy, wait] = useState(true),
    [msg, say] = useState(""),
    [sku, code] = useState(""),
    [rows, change] = useState([blank()]),
    [edit, editing] = useState<Row>();
  const disabled = read || paused || busy;
  async function load() {
    try {
      set(await api("desk"));
    } catch {
      set(undefined);
      say("Leitura indisponível. Confira o acesso do titular em QA.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    const dates = state?.list
      .flatMap((p: Row) => [
        p.expires,
        p.card?.validUntil,
        p.stockGate?.validUntil,
      ])
      .filter((x: number) => x > Date.now());
    if (dates?.length) {
      const timer = setTimeout(
        () => {
          set(undefined);
          void load();
        },
        Math.max(0, Math.min(...dates) - Date.now() + 5),
      );
      return () => clearTimeout(timer);
    }
  }, [state]);
  async function act(p: Row, op: string, data: Row = {}) {
    if (read || busy) return;
    wait(true);
    say("");
    try {
      await api("desk", {
        id: crypto.randomUUID(),
        op,
        sku: p.sku,
        version: p.version,
        ...data,
      });
      say("Registro atualizado. Sem alteração na Shopify.");
      if (op === "save") {
        editing(undefined);
        change([blank()]);
        code("");
      }
    } catch (e) {
      say(
        e instanceof Error && e.message.startsWith("Sem DRAFT")
          ? e.message
          : "Ação recusada. Confira pausa, formato, datas, duplicidade e versão.",
      );
    }
    await load();
  }
  function save() {
    let offers: Row[];
    try {
      offers = rows.map((r) => ({
        url: r.url,
        mode: r.mode,
        currency: r.mode === "listing" ? "USD" : "BRL",
        observed: Date.parse(r.observed + ":00-03:00"),
        cents: cents(r.price),
        ...(r.mode === "national"
          ? { national: serializeNational(r.national) }
          : {}),
      }));
    } catch {
      say(
        "Confira estoque anunciado, referência postal pública, prazo, taxas e valores nacionais.",
      );
      return;
    }
    if (
      rows.some(
        (r, i) =>
          offers[i].cents === null &&
          (!["index", "national"].includes(r.mode) || r.price !== ""),
      )
    ) {
      say("Confira os preços. Use até duas casas decimais.");
      return;
    }
    void act(edit ?? { sku, version: 0 }, "save", { rows: offers });
  }
  const go = (tab: string) => {
    choose(tab);
    say("");
  };
  return (
    <div className="desk11">
      <div className="deskTabs">
        {["Vitrine privada", "Pesquisa por SKU"].map((x) => (
          <button key={x} aria-pressed={tab === x} onClick={() => go(x)}>
            {x}
          </button>
        ))}
        <button
          disabled={busy}
          aria-label="Atualizar leitura local"
          onClick={() => {
            wait(true);
            say("");
            void load();
          }}
        >
          <RefreshCw size={15} />
        </button>
      </div>
      {msg && <div role="status">{msg}</div>}
      {busy && <small>Conferindo fontes…</small>}
      {state &&
        (tab === "Vitrine privada" ? (
          <Storefront
            list={state.list}
            openResearch={() => go("Pesquisa por SKU")}
          />
        ) : (
          <>
            <section>
              <h2>{edit ? "Nova revisão de " + edit.sku : "Novo candidato"}</h2>
              <p>
                Transcreva a fonte consultada nas últimas 168 horas. Preço
                anunciado por unidade, sem frete. A URL fica registrada sem
                consulta automática. Não inclua quantidade vendida, dados
                pessoais ou credenciais.
              </p>
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  save();
                }}
              >
                <label>
                  SKU da variante
                  <input
                    required
                    disabled={!!edit || disabled}
                    value={sku}
                    maxLength={40}
                    onChange={(e) => code(e.target.value)}
                  />
                </label>
                <small>
                  3 a 40 caracteres com letras e números. Use o mesmo SKU no
                  rascunho. Sem dados pessoais.
                </small>
                {rows.map((r, i) => (
                  <div className="deskLine" key={i}>
                    <label className="deskMethod">
                      Origem e método
                      <select
                        required
                        value={r.mode}
                        disabled={disabled}
                        onChange={(e) =>
                          change(
                            rows.map((v, j) =>
                              j === i
                                ? {
                                    ...v,
                                    mode: e.target.value,
                                    price: "",
                                    national: blankNational(),
                                  }
                                : v,
                            ),
                          )
                        }
                      >
                        {!r.mode && (
                          <option value="">
                            Informe como verificou esta fonte
                          </option>
                        )}
                        {Object.entries(methods).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(["url", "observed", "price"] as const).map((k) => (
                      <label key={k}>
                        {k === "url"
                          ? "URL pública"
                          : k === "observed"
                            ? "Observado em Brasília"
                            : r.mode === "listing"
                              ? "Anúncio em USD"
                              : r.mode === "index"
                                ? "Índice em BRL (opcional)"
                                : r.mode === "national"
                                  ? "Preço anunciado em BRL (opcional)"
                                  : "Preço em BRL"}
                        <input
                          disabled={disabled}
                          required={
                            k !== "price" ||
                            !["index", "national"].includes(r.mode)
                          }
                          type={
                            k === "observed"
                              ? "datetime-local"
                              : k === "url"
                                ? "url"
                                : "text"
                          }
                          value={r[k]}
                          onChange={(e) =>
                            change(
                              rows.map((v, j) =>
                                j === i ? { ...v, [k]: e.target.value } : v,
                              ),
                            )
                          }
                        />
                      </label>
                    ))}
                    {r.mode === "national" && (
                      <NationalFields
                        n={r.national}
                        disabled={disabled}
                        onChange={(national) =>
                          change(
                            rows.map((v, j) =>
                              j === i ? { ...v, national } : v,
                            ),
                          )
                        }
                      />
                    )}
                    {rows.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remover fonte"
                        onClick={() => change(rows.filter((_, j) => i !== j))}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ))}
                <small>
                  Uma URL por domínio comercial, sem parâmetros. CJ ou CJ Europa
                  em /product/…-p-….html, C7 Drop em /produto/…, Droyp em
                  /produtos/…, Magalu, Mercado Livre, Amazon Brasil ou Shopee.
                  Use índice quando não abriu a página. O valor do índice fica
                  fora dos cálculos e dos agentes.
                </small>
                <div>
                  <button
                    type="button"
                    disabled={disabled || rows.length === 3}
                    onClick={() => change([...rows, blank()])}
                  >
                    Adicionar fonte
                  </button>{" "}
                  <button disabled={disabled} className="primary">
                    Salvar para revisão
                  </button>{" "}
                  {edit && (
                    <button
                      type="button"
                      onClick={() => {
                        editing(undefined);
                        code("");
                        change([blank()]);
                      }}
                    >
                      Cancelar edição
                    </button>
                  )}
                </div>
              </form>
            </section>
            <section>
              <h2>Referências e vínculos</h2>
              <p>
                Retrato Shopify ·{" "}
                {state.readAt ? time(state.readAt) : "N/D ou desatualizado"}.
                Revisar uma observação permite vincular um rascunho. Fornecedor,
                estoque e frete confirmados, custo entregue final, demanda e
                margem continuam N/D. Anúncios nacionais são observações, não
                prova de expedição.
              </p>
              {!state.list.length && <small>Sem candidatos registrados.</small>}
              {state.list.map((p: Row) => (
                <div className="deskRow" key={p.sku + p.version}>
                  <h2>
                    {p.sku} · {p.status}
                  </h2>
                  <small>
                    Revisão {p.revision} · v{p.version} · vence{" "}
                    {time(p.expires)} · fornecedor N/D
                  </small>
                  {p.rows.map((r: Row) => (
                    <div key={r.market}>
                      <b>
                        {r.market} ·{" "}
                        {r.cents == null ? "N/D" : money(r.cents, r.currency)}
                      </b>{" "}
                      · {time(r.observed)}
                      <small>
                        {r.mode === "listing"
                          ? "Anúncio público CJ · transcrição manual · identidade não verificada por API"
                          : r.mode === "national"
                            ? "Anúncio público nacional · transcrição manual · sem equivalência confirmada"
                            : r.mode === "index"
                              ? "Índice · página e preço não verificados · sem equivalência confirmada"
                              : !r.mode
                                ? "Método anterior não registrado · sem equivalência confirmada"
                                : r.mode === "match" && p.spread != null
                                  ? "Página · equivalência conferida pelo titular"
                                  : r.mode === "match" &&
                                      p.status === "Em revisão"
                                    ? "Página marcada para conferência · sem equivalência confirmada"
                                    : "Página de varejo · sem equivalência confirmada"}
                      </small>
                      <small>{r.url}</small>
                      {r.mode === "national" && <NationalRead r={r} />}
                    </div>
                  ))}
                  {p.spread != null && (
                    <p>
                      Diferença entre preços de varejo com equivalência
                      conferida · {money(p.spread)}
                    </p>
                  )}
                  {p.status === "Em revisão" && (
                    <form
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        void act(p, "approve", {
                          checked: true,
                          comparable: new FormData(ev.currentTarget).has(
                            "comparable",
                          ),
                          share: new FormData(ev.currentTarget).has("share"),
                        });
                      }}
                    >
                      <label>
                        <input type="checkbox" required /> Conferi a
                        transcrição, o método e a data de cada observação. Não
                        estou aprovando produto ou fornecedor.
                      </label>
                      {p.rows.filter((r: Row) => r.mode === "match").length >=
                        2 && (
                        <label>
                          <input type="checkbox" name="comparable" /> Confirmei
                          nas páginas marcadas para equivalência o mesmo item,
                          variante, unidade e condições de pagamento. Calcular
                          apenas a diferença entre essas páginas.
                        </label>
                      )}
                      <label>
                        <input type="checkbox" name="share" /> Compartilhar
                        observações sem SKU, URL, IDs ou preço de índice com
                        ATLAS, MERCURY, TITAN e APOLLO em futuras análises
                        autorizadas. Substitui o foco anterior.
                      </label>
                      <button disabled={disabled}>
                        Registrar revisão da observação
                      </button>
                    </form>
                  )}
                  {p.shared && (
                    <small>Foco dos agentes · Assistida / bench / mesa</small>
                  )}
                  {p.status === "Revisado" && !p.linked && (
                    <form
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const d = new FormData(ev.currentTarget);
                        void act(p, "link", {
                          product: d.get("product"),
                          manual: true,
                          created: Date.parse(d.get("created") + ":00-03:00"),
                        });
                      }}
                    >
                      <label>
                        ID numérico do produto criado manualmente
                        <input
                          name="product"
                          required
                          pattern="[1-9][0-9]{0,19}"
                        />
                      </label>
                      <label>
                        Criação manual em Brasília
                        <input name="created" required type="datetime-local" />
                      </label>
                      <label>
                        <input required type="checkbox" /> Conferi o comprovante
                        de criação no Admin, o estado Rascunho e a variante
                        exata.
                      </label>
                      <button disabled={disabled}>
                        Vincular rascunho existente
                      </button>
                    </form>
                  )}
                  {p.linked && (
                    <section className="desk-stock-gate">
                      <b>{p.stockGate.assessment}</b>
                      <small>{p.stockGate.responsible}</small>
                      {p.stockGate.reasons.map((reason: string) => (
                        <p key={reason}>{reason}</p>
                      ))}
                      <p>{p.stockGate.next}</p>
                      <small>
                        NO-GO · Reserva, estoque de fornecedor e bloqueio
                        efetivo do checkout não verificados. Sem autorização de
                        venda.
                      </small>
                    </section>
                  )}
                  {p.linked && (
                    <span>
                      {p.card
                        ? "Rascunho confirmado na leitura"
                        : "Vínculo indisponível na leitura atual"}{" "}
                      <button
                        disabled={busy || read}
                        onClick={() => act(p, "unlink")}
                      >
                        Desvincular
                      </button>
                    </span>
                  )}
                  <div>
                    {["Em revisão", "Revisado"].includes(p.status) && (
                      <button
                        disabled={busy || read}
                        onClick={() => act(p, "reject")}
                      >
                        Rejeitar
                      </button>
                    )}{" "}
                    {["Revisado", "Expirado"].includes(p.status) && (
                      <button
                        disabled={busy || read}
                        onClick={() => act(p, "revoke")}
                      >
                        Revogar
                      </button>
                    )}{" "}
                    <button
                      disabled={disabled}
                      onClick={() => {
                        editing(p);
                        code(p.sku);
                        change(
                          p.rows.map((r: Row) => ({
                            url: r.url,
                            observed: dateInput(r.observed),
                            mode: r.mode ?? "",
                            price:
                              r.cents == null ? "" : (r.cents / 100).toFixed(2),
                            national: restoreNational(r.national),
                          })),
                        );
                        document.querySelector(".desk11")?.scrollIntoView();
                      }}
                    >
                      Revisar fontes
                    </button>
                  </div>
                </div>
              ))}
            </section>
          </>
        ))}
      <small>
        <LockKeyhole size={13} /> Ambiente privado · sem gravação na Shopify,
        mídia ou vendas
      </small>
    </div>
  );
}

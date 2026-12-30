import { useState, useEffect, useRef } from "react";
import type { Row } from "../core";
const date = (n: number) =>
  new Date(n).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const brl = (n: number | null) =>
  n === null
    ? "N/D"
    : (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function OfficialPod({ catalog: c, locked, act }: Row) {
  const [tick, set] = useState(Date.now);
  const busy = useRef(false),
    q = c.freight;
  const now = Math.max(tick, Date.now()),
    fresh = c.until > now,
    r = q?.result;
  useEffect(() => {
    const next = Math.min(
      ...[
        c.until,
        c.nextCatalog,
        q?.deadline,
        q?.retryAt,
        r?.expires,
        q?.nextQuote,
        c.until - 35000,
        ...(c.variants ?? []).map((v: Row) => v.mapping?.until),
      ].filter((x) => x > tick),
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => set(Date.now()),
      Math.max(0, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [tick, c]);
  async function submit(op: string, confirmation: string, prompt: string) {
    if (locked || busy.current || !confirm(prompt)) return;
    busy.current = true;
    try {
      await act(op, {
        revision: c.revision,
        id: crypto.randomUUID(),
        confirmation,
      });
    } finally {
      busy.current = false;
    }
  }
  const pending = q?.phase === "PENDENTE" && q.deadline > now;
  const current = r && r.expires > now;
  return (
    <section style={{ overflowWrap: "anywhere" }}>
      <h3>MERCURY e TITAN · Gubo oficial</h3>
      <p role="status">
        Catálogo · {c.phase === "LIDO" && !fresh ? "EXPIRADO" : c.phase} ·
        Produção sob demanda (POD)
      </p>
      {c.legacyAt && (
        <small>
          Histórico v1 preservado · {date(c.legacyAt)} · Revisão {c.revision}
        </small>
      )}
      {c.last && (
        <p>
          Última ação · {c.last.op} · {c.last.phase} · {date(c.last.at)}
        </p>
      )}
      <p>
        A Gubo recomenda sincronizar o catálogo uma vez por dia. Nunca consultar
        a cada pedido. Uma atualização excepcional exige autorização específica
        para cotação. Cinco minutos são o intervalo técnico mínimo entre
        tentativas.
      </p>
      {c.enabled ? (
        <button
          disabled={locked}
          onClick={() =>
            submit(
              "renewCatalog",
              "ONE_CATALOG_REFRESH",
              "Autoriza conferir a conexão e renovar uma página do catálogo oficial, sem custo? Duas leituras. Sem cotação ou pedido.",
            )
          }
        >
          Renovar catálogo oficial
        </button>
      ) : (
        c.nextCatalog && (
          <p>
            {c.nextCatalog > now
              ? "Limite técnico até " + date(c.nextCatalog)
              : "Atualize o painel para conferir autorização e pausa."}
          </p>
        )
      )}
      {fresh && (
        <>
          <p>
            Catálogo de {date(c.at)} · válido até {date(c.until)}
            {c.more ? " · página parcial" : ""}
          </p>
          {!c.variants.length && <p>Sem variantes nesta página.</p>}
          {c.variants.map((v: Row) => (
            <p key={v.sku}>
              Padrão <strong>{v.sku}</strong> · Código de uso {v.boundSku} ·{" "}
              {v.available ? "Disponível" : "Indisponível"} · Referência{" "}
              {brl(v.cents)}
              <br />
              Shopify DRAFT ·{" "}
              {v.mapping?.until > now
                ? "SKU vinculado exato" +
                  (v.mapping.variant
                    ? " · variante " + v.mapping.variant
                    : "") +
                  " · quantidade agregada no retrato " +
                  v.mapping.quantity +
                  " em " +
                  date(v.mapping.at)
                : "N/D · " +
                  (v.mapping?.reason ?? "vínculo ou retrato indisponível")}
            </p>
          ))}
        </>
      )}
      <p>
        Disponibilidade POD não comprova quantidade ou capacidade. Estoque
        físico exige saldo por local e data. Nenhuma escrita na Shopify.
      </p>
      {q && (
        <>
          <h4>Frete de referência · uma unidade</h4>
          <p>
            {q.sku} · CEP público {q.cep} · menor preço · {q.reason} ·{" "}
            {(r && !current) || (q.phase === "PENDENTE" && !pending)
              ? "EXPIRADA"
              : q.phase}
          </p>
          {q.quote && c.until > now + 35000 && (
            <button
              disabled={locked}
              onClick={() =>
                submit(
                  "quoteFreight",
                  "ONE_FREIGHT_SE_UNIT",
                  "Autoriza um único POST gratuito de cotação Gubo para 1 × " +
                    q.sku +
                    ", CEP " +
                    q.cep +
                    ", menor preço? Sem pedido, pagamento ou repetição.",
                )
              }
            >
              Cotar frete uma vez
            </button>
          )}
          {pending && (
            <p>
              Aguardar até {date(q.retryAt)}. Consultas {q.polls}/3.{" "}
              {q.poll && (
                <button
                  disabled={locked || now < q.retryAt}
                  onClick={() =>
                    submit(
                      "pollFreight",
                      "ONE_PENDING_READ",
                      "Consultar a mesma cotação pendente apenas por leitura, sem repetir o POST?",
                    )
                  }
                >
                  Consultar cotação pendente
                </button>
              )}
            </p>
          )}
          {current && (
            <p>
              {r.service} · {brl(r.cents)} · Produção {r.productionDays} +
              transporte {r.transitDays} = {r.days} dias úteis. Válida até{" "}
              {date(r.expires)}. Catálogo de {date(q.referenceAt)}.{" "}
              {(!fresh || !q.sameCatalog) &&
                "Sem vínculo vigente com o catálogo atual."}{" "}
              O frete pode mudar no pedido.
            </p>
          )}
          {q.reconcile && (
            <p role="alert">
              Tentativa retida para conciliação. Não repetir o POST.
            </p>
          )}
        </>
      )}
      <details>
        <summary>IRIS · Trocas e emissão fiscal · 30/12/2026</summary>
        <p>
          A marca atende o cliente final e emite a nota fiscal de venda. Também
          responde por trocas, devoluções e arrependimento. A Gubo documenta a
          operação com a marca e a remessa. Validar o enquadramento com a
          contabilidade.
        </p>
        <p>
          Prazos do parceiro para abrir chamado na Gubo com provas do pedido. Os
          direitos do consumidor permanecem preservados.
        </p>
        <ul>
          <li>
            Avaria de transporte ou falta de peças — até 7 dias corridos da
            entrega no destino. Incluir fotos do conteúdo, da embalagem e da
            etiqueta do pacote.
          </li>
          <li>
            Defeito — até 30 dias da entrega no destino. Incluir fotos e vídeo
            da peça, do defeito e da etiqueta interna.
          </li>
        </ul>
        <p>
          Se a Gubo exigir a peça para análise, devolver em até 10 dias corridos
          da solicitação pelo meio indicado. Sem devolução no prazo, o chamado é
          encerrado sem reposição.
        </p>
        <a
          href="https://gubo.com.br/termos?doc=termos-de-uso"
          target="_blank"
          rel="noopener noreferrer"
        >
          Termos de uso §§ 4.6, 6.7 e 8.2–8.4
        </a>
        {" · "}
        <a
          href="https://gubo.com.br/termos?doc=termos-da-integracao"
          target="_blank"
          rel="noopener noreferrer"
        >
          Integração §§ 7–8 e 10
        </a>
      </details>
      <small>
        APOLLO · Aquisição, custo entregue, taxas, devolução, CAC e margem N/D.
        NEXUS · Sem demanda comprovada ou aprovação de finalista.
      </small>
    </section>
  );
}

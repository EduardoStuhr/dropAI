import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { shopStatus } from "../shop-store.ts";
import { records } from "../sources/registry.ts";
import { iso } from "../sources/readers.ts";
import {
  detailScope,
  detailResults,
  type DetailResult,
} from "../cj-variant.ts";
import { limits } from "../provider.ts";
import type { Runtime } from "../agents/runtime.ts";

// Dated testimony supplied by the QA coordinator. Never consumed by tools or decisions.
const history = {
  source: "Relato de Dot • 28/12/2026 BRT • sem reconferência remota",
  entries: [
    "Pré REAL ONLY (#16–18) · 10/10 perfis em Assistida textual. NEXUS propôs um plano e quatro tarefas concluíram, APOLLO após ATLAS, TITAN e MERCURY. Sem prova de pesquisa web, mídia ou compra.",
    "Shopify 2026-10 · 0 produtos, 0 variantes, 0 níveis e 1 local no retrato. read_products, read_inventory e read_locations. Sem pedidos.",
    "CJ #19 · autenticação anterior. Às 21h17 BRT, C4 retornou HTTP 400 · CJ 1600300, parâmetros recusados. Duas leituras falhas acumuladas, 10 pontos reservados no dia UTC. Sem VID, peso ou preço. Estoque e frete não testados.",
    "IA · 22 tarefas históricas, 38 registros de uso, USD 0,004148 estimados. Sem verificação de saldo, fatura ou recarga.",
    "QA · restaurações informadas e #20 e #21 publicados em QA. #22 com 220 testes aprovados e um privado ignorado, CI 52414756134. Implantação posterior e produção não verificadas.",
  ],
};
const profiles = [
  [
    "NEXUS",
    "Coordenação",
    "Revalidar dependências e encaminhar decisão ao titular.",
  ],
  ["ATLAS", "Mercado", "Obter demanda mensurável na janela do item."],
  [
    "MERCURY",
    "Catálogo",
    "Conferir identidade e preço comparável da variante.",
  ],
  ["TITAN", "Fornecedor", "Verificar origem, estoque e serviço de entrega."],
  [
    "APOLLO",
    "Finanças",
    "Conciliar custos e recebimento antes de calcular margem.",
  ],
  [
    "ORION",
    "Planejamento",
    "Revisar finalidade, canal e consentimento vigente.",
  ],
  [
    "PIXEL",
    "Direção textual",
    "Confirmar licenças e direitos antes de qualquer imagem.",
  ],
  [
    "VISION",
    "Roteiro textual",
    "Revisar roteiro e direitos de voz antes de produzir vídeo.",
  ],
  [
    "IRIS",
    "Atendimento",
    "Definir responsável, canal e procedimento de escalada.",
  ],
  [
    "SENTINEL",
    "Controle",
    "Revalidar procedência, segurança e retiradas de consentimento.",
  ],
].map(([name, area, next]) => ({
  name,
  area,
  next,
  status: "Assistida REAL ONLY · N/D",
}));
function diagnostic(row?: Row | null) {
  if (
    !row ||
    !Number.isSafeInteger(row.started) ||
    row.started <= 0 ||
    row.started > Date.now() ||
    row.day !== iso(row.started) ||
    row.points !== 10
  )
    return null;
  let label = "Indeterminado • não repetir";
  try {
    const x = JSON.parse(row.summary);
    if (
      x &&
      Object.keys(x).length === 1 &&
      typeof x.result === "string" &&
      Object.hasOwn(detailResults, x.result) &&
      row.state === (x.result === "match" ? "complete" : "failed")
    )
      label = detailResults[x.result as DetailResult];
  } catch {}
  return { at: row.started, label };
}
const date = (t: number) => new Date(t).toISOString();
export async function report(e: Runtime, enabled: boolean) {
  const { get, stmt } = repo(e);
  const start = Date.now(),
    day = iso(start);
  const [
    control,
    shop,
    facts,
    cfg,
    usage,
    points,
    last,
    auth,
    flags,
    recent,
    c4,
    pending,
  ] = await Promise.all([
    get("control"),
    shopStatus(e),
    records(e),
    stmt("SELECT daily,monthly FROM engine_config WHERE id=1").first<Row>(),
    stmt(
      "SELECT count(*) n, sum(charge) cost,count(charge) priced FROM ledger",
    ).first<Row>(),
    stmt(
      "SELECT coalesce(sum(points),0) n FROM supplier_reads WHERE day=?",
      day,
    ).first<number>("n"),
    stmt(
      "SELECT day,started,state,points,summary FROM supplier_reads WHERE scope=? ORDER BY rowid DESC LIMIT 1",
      detailScope,
    ).first<Row>(),
    stmt(
      "SELECT state,expires FROM cj_auth WHERE started IS NOT NULL ORDER BY started DESC LIMIT 1",
    ).first<Row>(),
    stmt(
      "SELECT count(*) n FROM supplier_reads WHERE scope='C4:CN-BR:1:variant' AND state='failed'",
    ).first<number>("n"),
    stmt(`WITH latest AS (
        SELECT actor,run,id,updated,created,state,approval,row_number() OVER(PARTITION BY actor ORDER BY rowid DESC) AS rank
        FROM tasks WHERE input_policy='live-v1' AND mode='Assistida')
        SELECT t.actor,t.updated,t.created,t.state,
          (t.state='Concluída' AND t.approval=1 AND a.status='Ferramenta solicitada' AND b.status='Resposta validada'
            AND a.created>=t.created AND b.created>=a.created AND b.created<=t.updated
            AND a.charge>=0 AND b.charge>=0 AND a.web=0 AND b.web=0) AS paired
        FROM latest t LEFT JOIN ledger a ON a.task=t.id AND a.run=t.run AND a.actor=t.actor
        LEFT JOIN ledger b ON b.task=t.id||':2' AND b.run=t.run AND b.actor=t.actor
        WHERE t.rank=1`).all<Row>(),
    stmt(
      `SELECT checked FROM provider_checks WHERE service='CJ' AND origin='Externo • QA' AND mode='variant'
       AND status='C4 · Parâmetros recusados · HTTP 400 · CJ 1600300'
       AND checked BETWEEN (SELECT started FROM supplier_reads WHERE scope='C4:CN-BR:1:variant' AND state='failed' ORDER BY rowid DESC LIMIT 1) AND ?`,
      start,
    ).first<number>("checked"),
    stmt(
      "SELECT count(*) n FROM supplier_reads WHERE state='pending'",
    ).first<number>("n"),
  ]);
  const now = Date.now(),
    l = limits(e),
    paused = !control?.invalidControl && control?.paused === true,
    off = !control?.invalidControl && control?.scheduled === false;
  const dayLimit = cfg ? Math.min(cfg.daily, l.daily) : null,
    monthLimit = cfg ? Math.min(cfg.monthly, l.monthly) : null;
  const usd = (n: number | null) =>
    n !== null && Number.isSafeInteger(n) && n >= 0
      ? "USD " + (n / 1e6).toFixed(6).replace(".", ",")
      : "N/D";
  const totals = shop?.totals;
  const snapshot =
    totals && shop?.policy?.locations && !shop.policy.extra.length
      ? [
          totals.products,
          totals.variants,
          totals.levels,
          totals.locations,
        ].join(" / ") +
        " · " +
        shop.origin +
        " · " +
        date(shop.at)
      : "N/D";
  const source = (kind: string) => {
    const v = facts.find(
      (r) =>
        r.kind === kind &&
        r.status === "Revisada" &&
        !r.rejected &&
        r.expires > now,
    );
    return v
      ? "Referência de " + date(v.observed) + " revisada até " + date(v.expires)
      : "N/D";
  };
  const pair = auth?.state === "complete" && auth.expires > now + 60000;
  const check = (
    area: string,
    origin: string,
    evidence: string,
    owner: string,
    next: string,
    requires: string,
    status = "Bloqueado",
  ) => ({ area, origin, evidence, owner, next, requires, status });
  const areas = [
    check(
      "Acesso e segurança",
      "Worker · requisição atual",
      "Access do titular + Admin. Mesma origem e JSON nos POST. Sem CORS aberto.",
      "Dot",
      "Testar recusas de sessão, origem, limites e revogação no SHA instalado. Conferir rotação.",
      "QA isolado",
      "Parcial",
    ),
    check(
      "Pausa e agenda",
      "D1 · control",
      (paused ? "Pausado" : "Pausa não confirmada") +
        " · " +
        (off ? "Agenda desligada" : "Agenda não confirmada") +
        " · cron remoto N/D",
      "Dot",
      "Manter pausado e confirmar ausência de gatilhos e rotas de escrita.",
      "Acesso",
      paused && off ? "Controle local" : "Bloqueado",
    ),
    check(
      "Backup e reversão",
      "Relato histórico + teste local #22",
      "32 tabelas selecionadas em restauração descartável. Backup atual N/D.",
      "Dot",
      "Verificar cópia restrita, integridade, ponteiros, cofre e retorno ao SHA anterior.",
      "Antes de release",
    ),
    check(
      "IA e orçamento",
      "D1 · engine_config, ledger e limites do ambiente",
      "Limites efetivos de configuração por dia e mês " +
        usd(dayLimit) +
        " / " +
        usd(monthLimit) +
        ". Ledger acumulado " +
        (usage?.n && usage.priced === usage.n ? usd(usage.cost) : "N/D") +
        " estimados. Saldo N/D.",
      "Titular",
      "Conferir limites de USD 0,15/dia e 4,50/mês e recarga automática desligada. Não aumentar orçamento.",
      "Controles de acesso",
    ),
    check(
      "Shopify",
      "D1 · shop_active, shop_runs e shop_rows",
      "Produtos / variantes / níveis / locais · " +
        snapshot +
        ". Pedidos não integrados.",
      "Dot",
      "Manter catálogo separado; leitura pontual de pedidos exige autorização de dados protegidos nível 1 e app distinto read_orders. Nenhuma integração de pedidos, receita ou expedição comprovada.",
      "Acesso",
      "Parcial",
    ),
    check(
      "CJ e fornecedor",
      "D1 · cj_auth e supplier_reads",
      (pair ? "Par registrado dentro da validade nominal" : "Par vigente N/D") +
        " · falhas C4 registradas " +
        (flags ?? "N/D") +
        ". Variante revisada " +
        source("variant") +
        ".",
      "Dot",
      "Separar diagnóstico de rota e confirmação da variante. Gubo: sandbox apenas, sem homologação, reserva, pedido, fiscal ou contratação. Nenhum reteste sem autorização específica.",
      "Quota e autorização",
    ),
    check(
      "Origem e amostra",
      "D1 · fontes e pareceres",
      "Seleção manual " +
        source("candidate") +
        ". Qualidade, direitos e amostra N/D.",
      "Titular",
      "Conferir SKU, amostra, licenças e segurança. Renovar fontes expiradas ou rejeitadas.",
      "Identidade verificável",
    ),
    check(
      "Estoque e logística",
      "D1 · cadeia de fontes",
      "Estoque " +
        source("stock") +
        " · frete " +
        source("freight") +
        ". Custo entregue N/D.",
      "Operações",
      "Conferir depósito, quantidade, destino, prazo, serviço e devolução do mesmo item.",
      "Variante e revisão",
    ),
    check(
      "Demanda e preço",
      "Matriz comercial · 06B",
      "Demanda mensurável, preço comparável e conversão N/D.",
      "Comercial",
      "Validar fonte independente por item, mercado e janela.",
      "Produto identificado",
    ),
    check(
      "Caixa e margem",
      "D1 · fontes e matriz",
      "Câmbio BCB " + source("fx") + ". Margem, CAC e capital de giro N/D.",
      "Financeiro",
      "Conciliar aquisição, frete, taxas, tributos, retornos, prazo de repasse e reserva de caixa.",
      "Demanda e custo entregue",
    ),
    check(
      "Fiscal, privacidade e políticas",
      "Revisão humana pendente",
      "Revisão fiscal, jurídica e de dados N/D.",
      "Contador e jurídico",
      "Validar emissão, importação, LGPD, políticas, arrependimento e obrigações.",
      "Produto, operação e custos",
    ),
    check(
      "Marca, mídia e anúncios",
      "Contratos 07B e 08B",
      "Escopo privado. Nenhum direito de divulgação concedido pelo painel.",
      "Titular",
      "Revisar marca, domínio, claims, direitos, consentimento, ativos e orçamento de mídia.",
      "Revisão jurídica e margem",
    ),
    check(
      "Checkout e pagamentos",
      "Contrato 09B",
      "Pagamento, antifraude, estorno e conciliação N/D.",
      "Financeiro",
      "Exigir testes isolados de pagamento, estorno e reconciliação antes de liberar vendas.",
      "Políticas e caixa",
    ),
    check(
      "Fulfillment e suporte",
      "Contrato 09B",
      "Sem pedidos, atendimento ou expedição integrados. Checklist sem efeito transacional.",
      "Operações",
      "Validar reserva, expedição, suporte, retorno, contingência e intervenção humana.",
      "Fornecedor e checkout",
    ),
    check(
      "Decisão de lançamento",
      "Regra 10B",
      "Sem autorização comercial, de produção, marketing ou gasto.",
      "Titular",
      "Exigir novas provas vigentes e decisões expressas separadas. Não há ação de lançamento.",
      "Todos os critérios",
    ),
  ];
  return {
    version: "10B.1",
    base: "f378f42582d92b005297a5eb7a228beaf8c1a760",
    generated: date(now),
    verdict: "NO-GO",
    release: false,
    commercial: false,
    origin:
      "QA · leitura pontual do D1 e da configuração. Sem consulta externa. Não atesta a versão implantada.",
    history,
    profiles: profiles.map((p) => {
      const r = recent.results.find((v) => v.actor === p.name);
      if (
        !r ||
        !Number.isSafeInteger(r.created) ||
        !Number.isSafeInteger(r.updated) ||
        r.created < 1 ||
        r.updated < r.created ||
        r.updated > now
      )
        return p;
      return {
        ...p,
        status:
          date(r.updated) +
          " · " +
          (r.paired === 1
            ? "Duas rodadas registradas"
            : r.state === "Falhou"
              ? "Falha registrada"
              : "Sem confirmação de duas rodadas"),
      };
    }),
    areas,
    priorities: [
      "Dot · confirmar isolamento, pausa, acesso e restauração do SHA em QA.",
      "Dot e titular · decidir se autorizam uma única sonda CJ em janela livre. Validar a variante em etapa separada.",
      "Comercial e financeiro · comprovar amostra, demanda, logística, margem e caixa antes de comprometer recursos.",
    ],
    probe: {
      day,
      points,
      last: diagnostic(last),
      parameterErrorAt: Number.isSafeInteger(c4) && c4! > 0 ? date(c4!) : null,
      available:
        enabled &&
        pair &&
        control?.paused === false &&
        off &&
        pending === 0 &&
        points === 0 &&
        day === iso(now),
    },
  };
}

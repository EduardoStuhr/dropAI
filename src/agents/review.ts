// The provider selects checks, never the facts, authority, responsible party or wording.
import type { Row } from "../core.ts";
import { select } from "./tools.ts";

type Topic = {
  match: RegExp;
  title: string;
  owner: string;
  limit: string;
  paths: Record<string, string>;
};
const topics: Record<string, Topic> = {
  identidade: {
    match:
      /\b(identidade|sku|ean|ncm|variant\w*|atributos?|catalogo|descricao|cadastro)\b/,
    title: "Identidade da variante",
    owner: "MERCURY",
    limit: "Nome e aparência não comprovam a mesma variante.",
    paths: {
      ficha:
        "Confrontar modelo, cor e composição da ficha de origem com o rascunho.",
      codigos:
        "Conferir a correspondência do SKU e do EAN com a ficha técnica e validar a classificação fiscal com especialista.",
    },
  },
  estoque: {
    match:
      /\b(estoques?|disponiv\w*|disponibilidade|saldo|reserva|capacidade|sob demanda|fornecimento)\b/,
    title: "Estoque",
    owner: "TITAN",
    limit:
      "Disponibilidade anunciada não comprova reserva nem capacidade de expedição.",
    paths: {
      saldo_por_variante:
        "Verificar saldo livre por variante, local e data, separado das unidades comprometidas.",
      producao_sob_demanda:
        "Verificar se há produção sob demanda e qual capacidade e prazo têm confirmação documentada.",
    },
  },
  custo: {
    match: /\b(custos?|taxas?|impostos?|tribut\w*|despesas?|fiscal|tarifas?)\b/,
    title: "Custo entregue",
    owner: "APOLLO",
    limit: "Subtotal anunciado não comprova custo entregue.",
    paths: {
      composicao:
        "Conciliar item, embalagem, serviço e frete para a mesma quantidade, moeda e destino.",
      fiscal:
        "Identificar as taxas excluídas do subtotal e conferir base tributária e emissão fiscal com o contador.",
    },
  },
  devolucao: {
    match:
      /\b(devolu\w*|arrependimento|trocas?|reversa|reembolso\w*|retorno|cancelamento|cdc)\b/,
    title: "Devolução",
    owner: "IRIS",
    limit:
      "As condições de retorno e o custeio da logística reversa exigem política aplicável.",
    paths: {
      politica:
        "Conferir prazos, exceções e canal de arrependimento na política vigente, com revisão jurídica.",
      logistica_reversa:
        "Distinguir quem recebe e inspeciona o retorno e quem assume o frete reverso em cada motivo.",
    },
  },
  margem: {
    match:
      /\b(marg\w*|lucro\w*|rentabilidade|cac|receita|repasse|giro|contribuicao|resultado financeiro)\b/,
    title: "Margem e caixa",
    owner: "APOLLO",
    limit:
      "Sem receita líquida e custos conciliados da mesma venda, margem e CAC admissível ficam sem prova.",
    paths: {
      contribuicao:
        "Reconciliar preço efetivo e descontos com custos variáveis, taxas, tributos, devoluções e aquisição de clientes, sem dupla contagem.",
      caixa:
        "Confrontar os prazos de repasse e desembolso com a necessidade de capital de giro.",
    },
  },
  frete: {
    match:
      /\b(fretes?|cotacao|cotacoes|prazo\w*|entrega\w*|atras\w*|rastre\w*|envio|despacho|fornecedor\w*)\b/,
    title: "Frete e entrega",
    owner: "TITAN",
    limit: "Uma estimativa não comprova coleta ou entrega.",
    paths: {
      cotacao:
        "Conferir validade, origem, região de destino, modalidade, peso e quantidade da cotação para a variante.",
      rastreio:
        "Confrontar a previsão com eventos de coleta e trânsito da transportadora e identificar atrasos para revisão.",
    },
  },
  demanda: {
    match: /\b(demanda|mercado|venda\w*|amostra|interesse|vies|tendencia\w*)\b/,
    title: "Demanda",
    owner: "ATLAS",
    limit: "Anúncios, buscas e preços não medem vendas.",
    paths: {
      amostragem:
        "Delimitar período, praça e público da amostra e revisar viés de seleção.",
      vendas_observadas:
        "Separar interesse de vendas concluídas, descontando cancelamentos e duplicatas da mesma janela.",
    },
  },
  comparacao: {
    match:
      /\b(compar\w*|equival\w*|analogo\w*|concorr\w*|precos?|referencias?)\b/,
    title: "Comparabilidade",
    owner: "ATLAS",
    limit: "Uma diferença de preços não representa lucro.",
    paths: {
      equivalencia:
        "Verificar se variante, quantidade e acessórios coincidem antes de comparar.",
      condicoes:
        "Separar preços de índice e de página e conferir data, moeda, frete e meio de pagamento.",
    },
  },
  campanha: {
    match:
      /\b(oferta\w*|campanha\w*|anuncios?|publico|marketing|conversao|promocao)\b/,
    title: "Oferta privada",
    owner: "ORION",
    limit: "Plano editorial não demonstra tráfego, resultado ou consentimento.",
    paths: {
      alegacoes:
        "Relacionar cada alegação a uma prova vigente da variante e marcar as lacunas.",
      mensuracao:
        "Definir hipótese e critério de comparação isolando uma variável, sem atribuir resultado.",
    },
  },
  arte: {
    match:
      /\b(imag\w*|foto\w*|arte|direitos?|licenca\w*|visual|composicao|iluminacao)\b/,
    title: "Direção de arte",
    owner: "PIXEL",
    limit:
      "Conceito textual privado não comprova direitos de uso nem fidelidade.",
    paths: {
      licenca:
        "Verificar autoria, prazo, canais permitidos e consentimento da licença.",
      fidelidade:
        "Comparar cores, proporções e acessórios com a amostra autorizada antes de representar o item.",
    },
  },
  roteiro: {
    match:
      /\b(video\w*|roteiro\w*|cena\w*|reel\w*|movimento|audiovisual|narrativa)\b/,
    title: "Roteiro privado",
    owner: "VISION",
    limit: "Descrição de cena não comprova produção de mídia nem eficácia.",
    paths: {
      cenas:
        "Separar enquadramento e movimento de qualquer demonstração que exija amostra fiel.",
      narrativa:
        "Revisar narração e transições para identificar promessas implícitas e material sem licença.",
    },
  },
  atendimento: {
    match:
      /\b(atendimento|reclam\w*|suporte|escalonamento|triagem|chamado\w*)\b/,
    title: "Atendimento",
    owner: "IRIS",
    limit: "Tarefas internas não comprovam pedidos ou contato.",
    paths: {
      triagem:
        "Distinguir a natureza da ocorrência e identificar qual evidência mínima falta para a triagem.",
      escalonamento:
        "Identificar o ponto de revisão humana antes de qualquer compromisso de solução.",
    },
  },
  controle: {
    match:
      /\b(diverg\w*|conflito\w*|inconsist\w*|duplic\w*|privacidade|risco\w*|seguranca|auditoria|repet\w*|fraude)\b/,
    title: "Integridade",
    owner: "SENTINEL",
    limit:
      "Conflito ou repetição exige conferência independente antes de concluir.",
    paths: {
      conciliacao:
        "Confrontar origem, versão e data dos registros divergentes com o último registro íntegro.",
      isolamento:
        "Verificar duplicidade de eventos, separação de ambientes e minimização dos dados.",
    },
  },
  fluxo: {
    match:
      /\b(fila|fluxo|plano|dependencia\w*|pausa|agenda|limites?|teto|orcamento|gates?|prioridade\w*)\b/,
    title: "Coordenação",
    owner: "NEXUS",
    limit: "Conclusão técnica não concede autorização operacional.",
    paths: {
      dependencias:
        "Mapear quais leituras precisam de revisão vigente antes de considerar as etapas dependentes.",
      limites:
        "Conferir pausa, agenda, autorização e teto disponível de cada etapa sem alterar controles.",
    },
  },
};
const defaults: Record<string, string> = {
  NEXUS: "fluxo",
  ATLAS: "demanda",
  MERCURY: "identidade",
  TITAN: "estoque",
  APOLLO: "margem",
  ORION: "campanha",
  PIXEL: "arte",
  VISION: "roteiro",
  IRIS: "atendimento",
  SENTINEL: "controle",
};

function scope(v: Row) {
  if (v.validation?.blocked)
    return "Revisão bloqueada. Nenhuma referência utilizável.";
  if (v.tool === "bench" && v.market)
    return "Transcrição pública revisada. Sem confirmação pela API do fornecedor.";
  if (v.tool === "trace")
    return "Somente fila interna. Sem ferramenta autorizada para pedidos.";
  if (v.styleDraft)
    return "Direção privada compartilhada. Sem prova comercial.";
  if (v.origin === "Referências revisadas")
    return "Somente as referências revisadas desta leitura.";
  if (v.tool === "catalog" && v.origin === "sincronizado")
    return "Retrato da loja. Sem confirmação do fornecedor.";
  return "Sem fonte verificada disponível nesta leitura.";
}

function gap(key: string, v: Row) {
  if (v.validation?.blocked) return "Referência bloqueada para análise.";
  const ads: Row[] =
    v.tool === "bench"
      ? (v.market?.observations ?? []).filter(
          (r: Row) => r.source === "anúncio nacional",
        )
      : [];
  const conflicting =
    ads.some((r) => r.national?.availability === "unavailable") &&
    ads.some((r) => r.national?.availability === "announced");
  if (key === "identidade" && ads.length)
    return "Falta confirmar EAN e NCM da variante de origem.";
  if (key === "estoque") {
    if (v.references?.some((r: Row) => r.kind === "stock"))
      return "Posição observada sem reserva vinculada à variante.";
    if (conflicting)
      return "Indicações diferentes entre anúncios. Saldo livre não confirmado.";
    if (ads.some((r) => r.national?.stockUnits != null))
      return "Há quantidade anunciada, sem confirmação de saldo reservável.";
    if (v.tool === "catalog" && v.origin === "sincronizado")
      return v.available == null
        ? "Saldo da loja indisponível."
        : "Saldo local não comprova estoque na origem.";
  }
  if (
    key === "custo" &&
    (ads.some((r) => r.national?.partialDeliveredCents != null) ||
      v.subtotal != null)
  )
    return "Só há composição parcial. Taxas, tributos e devoluções exigem conferência.";
  if (key === "frete" && v.references?.some((r: Row) => r.kind === "freight"))
    return "A estimativa revisada não comprova o custo para o destino final.";
  if (key === "frete" && ads.some((r) => r.national?.freightCents != null))
    return "Há estimativa anunciada, sem cotação vinculante.";
  if (
    key === "comparacao" &&
    v.market?.observations.some((r: Row) => r.method === "índice")
  )
    return "Índice sem preço verificado na página de origem.";
  if (key === "devolucao")
    return "Sem política de devolução verificada nesta leitura.";
  if (key === "demanda" && v.references?.some((r: Row) => r.kind === "fx"))
    return "Câmbio observado sem volume de vendas verificado.";
  if (key === "margem" && v.market)
    return "Faltam custo entregue e receita realizada da mesma variante.";
  if (key === "controle" && conflicting)
    return "Anúncios com indicações de disponibilidade diferentes. Equivalência pendente.";
  const missing: Record<string, string> = {
    identidade: "Falta correspondência independente entre ficha e variante.",
    estoque: "Sem confirmação de saldo livre ou de capacidade de produção.",
    custo: "Falta composição completa por unidade e destino.",
    margem: "Sem receita e custos conciliados para a mesma janela.",
    frete: "Falta confirmação de serviço para a variante e o destino.",
    comparacao: "Sem base suficiente para inferir paridade entre ofertas.",
    demanda: "Sem série de vendas verificadas para o mercado e período.",
    controle: "Sem reconciliação independente nesta leitura.",
    fluxo:
      "A leitura não demonstra que as dependências e autorizações estão vigentes.",
    atendimento: "Sem ocorrência de atendimento verificada nesta leitura.",
    arte: "Não há comprovação de direitos sobre uma imagem fiel à variante.",
    roteiro: "Falta prova de correspondência de cada cena com o item.",
    campanha: "Sem validação de alegações e resultados da campanha.",
  };
  return missing[key] ?? "Sem prova suficiente nesta leitura.";
}

// The same compiler drives the strict schema and server-side validation.
// Only short enum keys travel over the wire. No model text is interpolated.
export function reviewContract(t: Row, v: Row) {
  if (t.input_policy !== "live-v1" || t.mode !== "Assistida") return null;
  const goal = String(t.goal)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const gubo = /\bgubo\b/.test(goal);
  const found = Object.keys(topics).filter((k) => topics[k].match.test(goal));
  const keys = found.length ? found.slice(0, 6) : [defaults[t.actor]];
  const fields: Row = Object.fromEntries(
    keys.map((k) => [k, select(Object.keys(topics[k].paths))]),
  );
  if (keys.length > 1) fields.prioridade = select(keys);
  return {
    fields,
    compile(data: Row) {
      if (Object.keys(fields).some((k) => !fields[k].enum.includes(data[k])))
        return null;
      const priority = keys.length > 1 ? data.prioridade : keys[0];
      return {
        version: "11.9",
        scope:
          scope(v) +
          (gubo
            ? " Sem ferramenta autorizada para consultar a Gubo nesta tarefa. Catálogo de teste não comprova estoque, frete ou preço comercial."
            : ""),
        coverage: !found.length
          ? "Objetivo sem tema reconhecido. Revisão geral do perfil."
          : found.length > keys.length
            ? "Cobertura parcial. Temas fora do limite: " +
              found
                .slice(keys.length)
                .map((k) => topics[k].title)
                .join(", ") +
              "."
            : null,
        checks: [priority, ...keys.filter((k) => k !== priority)].map((k) => ({
          topic: k,
          title: topics[k].title,
          owner: topics[k].owner,
          gap: gubo ? "Sem prova comercial da Gubo nesta leitura." : gap(k, v),
          limit: topics[k].limit,
          next: topics[k].paths[data[k]],
        })),
      };
    },
  };
}

// Uso local: node --experimental-strip-types tools/organic-marketing.ts
// Imprime em JSON os rascunhos, o calendário, a proposta de cupom e os tetos.
// Não grava arquivos, não publica e não envia nada.
import {
  acquisitionCeiling,
  angles,
  customerMessageDraft,
  generateOrganicDraft,
  launchCouponProposal,
  organicCalendar,
  productKeys,
  type MessageKind,
  type OrganicChannel,
} from "../src/agents/organic-marketing.ts";
import { defaultApolloFinanceConfig } from "../src/apollo-finance.ts";

const kinds: MessageKind[] = [
  "boas_vindas",
  "lancamento",
  "carrinho",
  "pedido_confirmado",
  "pedido_enviado",
  "pos_entrega",
];

const output = {
  aviso: "Rascunhos locais. Nada foi publicado, enviado ou criado na loja.",
  rascunhos: productKeys.flatMap((product) =>
    angles.map((angle) =>
      generateOrganicDraft({ product, angle, channel: "instagram" }),
    ),
  ),
  calendario: organicCalendar(),
  publicacoes: organicCalendar().map((c) =>
    (["facebook"] as OrganicChannel[])
      .concat(c.channels.filter((x) => x !== "facebook"))
      .map((channel) => ({
        day: c.day,
        product: c.product,
        angle: c.angle,
        channel,
        ...(() => {
          const d = generateOrganicDraft({
            product: c.product,
            angle: c.angle,
            channel,
            day: c.day,
          });
          return { text: d.text, link: d.link };
        })(),
      })),
  ),
  cupom: launchCouponProposal(),
  aquisicao: productKeys.map((p) => ({
    advanced: acquisitionCeiling(p),
    basic: acquisitionCeiling(p, {
      ...defaultApolloFinanceConfig,
      shopifyPlan: "basic",
    }),
  })),
  mensagens: (["email", "whatsapp"] as const).flatMap((channel) =>
    kinds.map((kind) => customerMessageDraft({ kind, channel, consent: true })),
  ),
};
console.log(JSON.stringify(output, null, 2));

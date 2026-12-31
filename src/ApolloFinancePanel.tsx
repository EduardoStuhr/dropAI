import { useState } from "react";
import {
  apolloFinanceBoard,
  defaultApolloFinanceConfig,
  paymentLabels,
  zoneLabels,
  type ApolloFinanceConfig,
  type ShopifyPlan,
} from "./apollo-finance";
import { readMoney } from "./unit-economics";

const money = (cents: number | null) =>
  cents === null
    ? "N/D"
    : (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      });

export function ApolloFinancePanel({ official }: { official: boolean }) {
  const [plan, setPlan] = useState<ShopifyPlan>("advanced");
  const [zone1Real, setZone1Real] = useState("27,31");
  const [zone2Real, setZone2Real] = useState("34,26");
  const [shopifyMonthly, setShopifyMonthly] = useState("");
  const [meiOn, setMeiOn] = useState(false);

  if (official)
    return (
      <section>
        <h2>APOLLO · controle financeiro</h2>
        <p>
          Produção · N/D. Sem pedido integrado, a margem, o orçamento e o ponto
          de equilíbrio permanecem vazios.
        </p>
      </section>
    );

  const zone1 = readMoney(zone1Real);
  const zone2 = readMoney(zone2Real);
  const monthly = shopifyMonthly.trim() ? readMoney(shopifyMonthly) : null;
  const config: ApolloFinanceConfig = {
    ...defaultApolloFinanceConfig,
    shopifyPlan: plan,
    freight: {
      sul_sudeste_centro_oeste: {
        ...defaultApolloFinanceConfig.freight.sul_sudeste_centro_oeste,
        realCostCents: zone1 ?? 0,
      },
      norte_nordeste: {
        ...defaultApolloFinanceConfig.freight.norte_nordeste,
        realCostCents: zone2 ?? 0,
      },
    },
    shopifyMonthlyCents: monthly,
    meiDasEnabled: meiOn,
  };
  const invalid =
    zone1 === null ||
    zone2 === null ||
    (shopifyMonthly.trim() !== "" && monthly === null);
  // Este resultado só é exibido quando todos os campos preenchidos são válidos.
  const board = apolloFinanceBoard(undefined, config);

  return (
    <>
      <section>
        <div className="line">
          <h2>APOLLO · controle financeiro</h2>
        </div>
        <p>
          Estimativa do QA, com preços e custos do cadastro inicial do C7. Não
          representa vendas, receita ou lucro realizado. Os fretes iniciais são
          cotações anteriores e precisam ser confirmados. Decisões da fase 2,
          somente leitura de cálculo. Taxas sobre preço + frete cobrado. NF 4%
          sempre. Reserva de devolução 5% do preço. Nada é gravado nem enviado
          ao gateway.
        </p>
        <div className="fields">
          <label>
            Plano Shopify
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as ShopifyPlan)}
            >
              <option value="advanced">Advanced · 0,6%</option>
              <option value="basic">Basic · 2%</option>
            </select>
          </label>
          <label>
            Frete estimado Sul, Sudeste e Centro-Oeste (R$)
            <input
              inputMode="decimal"
              maxLength={16}
              value={zone1Real}
              onChange={(e) => setZone1Real(e.target.value)}
            />
          </label>
          <label>
            Frete estimado Norte e Nordeste (R$)
            <input
              inputMode="decimal"
              maxLength={16}
              value={zone2Real}
              onChange={(e) => setZone2Real(e.target.value)}
            />
          </label>
          <label>
            Plano Shopify mensal (R$)
            <input
              inputMode="decimal"
              maxLength={16}
              value={shopifyMonthly}
              onChange={(e) => setShopifyMonthly(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={meiOn}
              onChange={(e) => setMeiOn(e.target.checked)}
            />{" "}
            Incluir MEI DAS R$ 88,15 a partir de 2027
          </label>
        </div>
      </section>
      {invalid && (
        <p role="alert">
          N/D · Informe valores válidos para os fretes e, se preenchido, para o
          plano Shopify mensal. Nenhum valor padrão foi aplicado.
        </p>
      )}
      {!invalid && (
        <>
      <section>
            <h2>Estimativa de lucro por produto, pagamento e zona</h2>
        <p>
              Zona 1 Sul, Sudeste e Centro-Oeste: cobrado {money(2750)}, prazo
              5–10 dias úteis, folga{" "}
              {money(board.freightGaps.sul_sudeste_centro_oeste)}. Pior caso ES;
              PAC R$ 22,86 para Porto Alegre, Belo Horizonte e Brasília. Zona 2
              Norte e Nordeste: cobrado {money(3500)}, prazo 7–21 dias úteis,
              folga {money(board.freightGaps.norte_nordeste)}. Pior caso Manaus;
              Recife R$ 28,56.
        </p>
        <table>
          <thead>
            <tr>
              <th>Produto</th>
              <th>Pagamento</th>
              <th>Zona</th>
              <th>Receita</th>
              <th>Custo total</th>
              <th>Lucro</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row) => (
              <tr key={row.sku + row.payment + row.zone}>
                <td>{row.title}</td>
                <td>{paymentLabels[row.payment]}</td>
                <td>{zoneLabels[row.zone]}</td>
                <td>{money(row.revenueCents)}</td>
                <td>{money(row.totalCostCents)}</td>
                <td>{money(row.profitCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2>Orçamento mensal</h2>
        <dl>
          <div>
            <dt>Total</dt>
            <dd>{money(board.budget.totalCents)}</dd>
          </div>
          <div>
            <dt>Reserva de giro</dt>
            <dd>{money(board.budget.workingCapitalCents)}</dd>
          </div>
          <div>
            <dt>Devoluções</dt>
            <dd>{money(board.budget.returnsCents)}</dd>
          </div>
          <div>
            <dt>Anúncios</dt>
            <dd>{money(board.budget.adsCents)}</dd>
          </div>
          <div>
            <dt>Capital por pedido</dt>
            <dd>{money(board.capital.capitalNeededCents)}</dd>
          </div>
          <div>
            <dt>Pedidos simultâneos se o C7 fosse antecipado</dt>
            <dd>{board.capital.simultaneousOrdersIfPrepaid}</dd>
          </div>
        </dl>
        <p>{board.capital.rule} {board.capital.coverageLabel}</p>
      </section>
      <section>
        <h2>Ponto de equilíbrio</h2>
        <dl>
          <div>
            <dt>Fixos mensais</dt>
            <dd>{money(board.breakEven.fixedMonthlyCents)}</dd>
          </div>
          <div>
            <dt>Menor lucro por venda</dt>
            <dd>{money(board.breakEven.minProfitCents)}</dd>
          </div>
          <div>
            <dt>Vendas/mês</dt>
            <dd>
              {board.breakEven.salesPerMonth === null
                ? "N/D"
                : board.breakEven.salesPerMonth}
            </dd>
          </div>
        </dl>
        <p>{board.breakEven.reason}</p>
      </section>
    </>
      )}
    </>
  );
}

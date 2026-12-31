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
  const [sulReal, setSulReal] = useState("27,31");
  const [demaisReal, setDemaisReal] = useState("40,00");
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

  const sul = readMoney(sulReal);
  const demais = readMoney(demaisReal);
  const monthly = shopifyMonthly.trim() ? readMoney(shopifyMonthly) : null;
  const config: ApolloFinanceConfig = {
    ...defaultApolloFinanceConfig,
    shopifyPlan: plan,
    freight: {
      sul_sudeste: {
        chargedCents: 2750,
        realCostCents: sul ?? defaultApolloFinanceConfig.freight.sul_sudeste.realCostCents,
      },
      demais: {
        chargedCents: 4000,
        realCostCents:
          demais ?? defaultApolloFinanceConfig.freight.demais.realCostCents,
      },
    },
    shopifyMonthlyCents: monthly,
    meiDasEnabled: meiOn,
  };
  const board = apolloFinanceBoard(undefined, config);

  return (
    <>
      <section>
        <div className="line">
          <h2>APOLLO · controle financeiro</h2>
        </div>
        <p>
          Decisões da fase 2, somente leitura de cálculo. Taxas sobre preço +
          frete cobrado. NF 4% sempre. Reserva de devolução 5% do preço. Nada é
          gravado nem enviado ao gateway.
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
            Custo real Sul+Sudeste (R$)
            <input
              inputMode="decimal"
              maxLength={16}
              value={sulReal}
              onChange={(e) => setSulReal(e.target.value)}
            />
          </label>
          <label>
            Custo real Demais (R$)
            <input
              inputMode="decimal"
              maxLength={16}
              value={demaisReal}
              onChange={(e) => setDemaisReal(e.target.value)}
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
      <section>
        <h2>Lucro por produto, pagamento e zona</h2>
        <p>
          Frete cobrado Sul+Sudeste {money(2750)} · Demais {money(4000)}. Folga
          Sul {money(board.freightGaps.sul_sudeste)} · Demais{" "}
          {money(board.freightGaps.demais)}.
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
  );
}

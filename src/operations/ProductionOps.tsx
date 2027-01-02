import { useEffect, useState } from "react";
import type { Row } from "../core";
import { C7PaymentPanel } from "./C7PaymentPanel";

const money = (cents: unknown) =>
  typeof cents === "number"
    ? "R$ " + (cents / 100).toFixed(2).replace(".", ",")
    : "N/D";

export function ProductionOps({
  api,
  commercial,
  paused,
  read,
}: {
  api: (path: string, body?: Row) => Promise<Row>;
  commercial?: Row;
  paused?: boolean;
  read?: boolean;
}) {
  const [board, setBoard] = useState<Row>();
  const [message, setMessage] = useState("");

  async function refresh() {
    try {
      setBoard(await api("procedures"));
      setMessage("");
    } catch {
      setBoard(undefined);
      setMessage("Operações de produção indisponíveis. Confira as flags e a sessão.");
    }
  }
  useEffect(() => {
    refresh();
  }, []);

  const orders = Array.isArray(commercial?.recent) ? commercial.recent : [];
  return (
    <section aria-label="Operações de produção">
      <h2>Operações · produção</h2>
      <p>
        Pedidos reais da Shopify, pagamento C7 feito por você e rastreio. O
        TITAN nunca compra nem paga o fornecedor. Caminhos Gubo, CJ, compra e
        pagamento automáticos permanecem desligados.
      </p>
      {paused && (
        <p role="status">
          Pausa ativa: a escrita de rastreio na Shopify fica bloqueada. Leituras,
          e-mails ao titular e o ciclo dos agentes seguem as flags próprias.
        </p>
      )}
      <h3>Pedidos</h3>
      <p>{commercial?.reason ?? "Pedidos não integrados · receita e margem N/D."}</p>
      <p>
        Quantidade: {commercial?.orders ?? "N/D"} · Receita: {money(commercial?.revenueCents)} ·
        Margem estimada: {money(commercial?.marginCents)}
      </p>
      {orders.length === 0 && commercial?.orders === 0 && <p>0 pedidos reais recentes.</p>}
      {orders.map((o: Row) => (
        <p key={String(o.name)}>
          {o.name} · {o.financial} · {o.fulfillment}
          {o.cancelled ? " · cancelado" : ""}
        </p>
      ))}
      {board?.flags && (
        <p>
          Leitura {board.flags.read ? "ligada" : "desligada"} · e-mail{" "}
          {board.flags.email ? "ligado" : "desligado"} · ciclo{" "}
          {board.flags.routines ? "ligado" : "desligado"} · C7{" "}
          {board.flags.c7 ? "ligado" : "desligado"} · escrita de rastreio{" "}
          {board.flags.writes ? "ligada" : "desligada"} · polling C7{" "}
          {board.flags.poll ? "ligado" : "desligado"}
        </p>
      )}
      <C7PaymentPanel api={api} read={read} production />
      {message && <p role="status">{message}</p>}
      <button type="button" onClick={refresh}>
        Atualizar operações
      </button>
    </section>
  );
}

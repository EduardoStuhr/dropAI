import { ReceiptReview } from "./ReceiptReview";
import { OfficialShop } from "./OfficialShop";
import { Primary } from "./Primary";
import { OfficialPod } from "./OfficialPod";
import { Sourcing } from "./Sourcing";
import { Pilot } from "./Pilot";
import type { Row } from "../core";
export function OfficialResearch({ data, act, pause, message, locked }: Row) {
  const { control, pilot, catalog } = data;
  const disabled =
    locked ||
    control.paused ||
    control.scheduled !== false ||
    control.invalidControl ||
    control.level !== 2;
  return (
    <div className="hub ac-connect">
      <div className="line">
        <h2>Pesquisa oficial · acesso privado</h2>
        <button
          disabled={control.invalidControl || (control.paused && locked)}
          onClick={pause}
        >
          {control.paused ? "Retomar pesquisa" : "Pausa de emergência"}
        </button>
      </div>
      <p role="status">
        {control.paused ? "Pausado" : "Manual"} · Nível {control.level} · Agenda
        bloqueada · Sem venda ou pagamento
      </p>
      {control.level !== 2 && (
        <p>
          Para consultar, selecione o nível 2 em Configurações e retome a
          pesquisa. Cada consulta requer confirmação.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {data.review && <ReceiptReview review={data.review} />}
      <Sourcing data={data.sourcing} act={act} locked={disabled} />
      <Primary data={data.primary} act={act} locked={disabled} />
      <details>
        <summary>Recibo do piloto encerrado · histórico</summary>
        <Pilot status={pilot} locked={true} act={act} />
      </details>
      {data.shop && (
        <OfficialShop shop={data.shop} act={act} locked={disabled} />
      )}
      <OfficialPod catalog={catalog} act={act} locked={disabled} />
    </div>
  );
}

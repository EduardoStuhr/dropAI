// TEST FIXTURES ONLY. No store export, customer, actual lead or real price.
export const grants = ["read_products", "read_inventory", "read_locations"];
export const now = "2026-12-28T00:00:00Z";
export const shop = () => ({
  SHOP_DOMAIN: "example.myshopify.com",
  SHOP_READ_ENABLED: "true",
  SHOP_TOKEN: crypto.randomUUID(),
  SHOP_TOKEN_EXPIRES_AT: new Date(Date.now() + 3600000).toISOString(),
});
export const scopes = (handles = grants) => ({
  data: {
    currentAppInstallation: {
      accessScopes: handles.map((handle) => ({ handle })),
    },
  },
});
export const product = (n: number) => ({
  id: "P" + n,
  title: "Teste " + n,
  description: "Sintético",
  productType: "Teste",
  vendor: "Varejista de teste",
  status: "DRAFT",
  tags: ["TESTE"],
  updatedAt: now,
  featuredMedia: {
    preview: { image: { url: "https://example.invalid/sample" } },
  },
});
export const variant = (n: number, tracked = false) => ({
  id: "V" + n,
  product: { id: "P" + n },
  title: "Teste",
  sku: "TEST-" + n,
  price: "10.00",
  compareAtPrice: null,
  inventoryQuantity: 4,
  inventoryPolicy: "DENY",
  updatedAt: now,
  inventoryItem: { id: "I" + n, tracked },
});
export const location = { id: "L1", name: "Teste", isActive: true };
export const level = {
  id: "Q1",
  updatedAt: now,
  item: { id: "I1", tracked: true },
  quantities: [
    { name: "available", quantity: 4 },
    { name: "committed", quantity: 1 },
  ],
};
export function page(
  nodes: unknown[],
  next: string | null = null,
  key = "products",
  place = "L1",
) {
  const part = {
    nodes,
    pageInfo: { hasNextPage: next !== null, endCursor: next },
  };
  return {
    data:
      key === "levels"
        ? { location: { id: place, inventoryLevels: part } }
        : { [key]: part },
  };
}
export const study: Record<string, unknown[]> = {
  Origem: [{ synthetic: true, data: now }],
  Produtos: [
    {
      ID: "P01",
      Produto: "TESTE",
      "Função e problema": "teste",
      "Falha a testar": "teste",
    },
  ],
  Ranking: [{ ID: "P01", Produto: "TESTE", "Demanda /20": 1 }],
  Ofertas: [{ ID: "P01", "Preço exibido R$": 5 }],
  Mercados: [{ Mercado: "Brasil" }],
  Nichos: [{ Nicho: "TESTE" }],
  Concorrentes: [{ Vitrine: "TESTE" }],
  Resumo: [{ Teste: true }],
  Riscos: [],
  Projeções: [],
  Cotações: [],
  Piloto: [
    {
      ID: "P01",
      Produto: "TESTE",
      "Preço teste R$": 10,
      "Custo alvo R$": 5,
      "Frete R$": 1,
    },
  ],
  Hipóteses: ["Baixo", "Base", "Alto"].map((Cenário, i) => ({
    Cenário,
    "Preço ×": 0.9 + i / 10,
    "Produto ×": 1,
    "Frete ×": 1,
    "Tributos %": 0,
    "Shopify %": 0,
    "Gateway %": 0,
    "Devolução %": 0,
    "CAC R$": 1,
    "Fixos R$/mês": 0,
    "Dias de caixa": 5,
    "Embalagem R$": 0,
  })),
};

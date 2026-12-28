// Only presentation tokens are shared. No product data or laboratory imports.
export const directions = {
  editorial: "Editorial",
  grid: "Modular",
  organic: "Orgânica",
};
export const palettes = { clay: "Argila", pine: "Floresta", ocean: "Oceano" };
export const faces = {
  serif: "Serifada",
  sans: "Sem serifa",
  mono: "Monoespaçada",
};
export const settings = {
  direction: directions,
  palette: palettes,
  face: faces,
};
export type Draft = {
  direction: keyof typeof directions;
  palette: keyof typeof palettes;
  face: keyof typeof faces;
};

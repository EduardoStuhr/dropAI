import { fonts } from "./fonts";
for (const [name, weight, style, content] of fonts) {
  const face = new FontFace(
    name,
    Uint8Array.from(atob(content), (ch) => ch.charCodeAt(0)),
    { weight, style },
  );
  document.fonts.add(face);
  face
    .load()
    .catch(() => (document.documentElement.dataset.typeFallback = "true"));
}

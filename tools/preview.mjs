// A self-contained, read-only copy for local review. Never served by the Worker.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const sim = process.argv.includes("--sim");
const marketing = process.argv.includes("--marketing");
const result = await build({
  stdin: {
    contents: `
import React from 'react'
import {createRoot} from 'react-dom/client'
import Studio from './src/${sim ? "sim/Simulation" : marketing ? "marketing/Marketing" : "studio/Studio"}'
createRoot(document.getElementById('root')).render(<Studio/>)
`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  outfile: "preview.js",
  bundle: true,
  write: false,
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
const asset = (ext) =>
  result.outputFiles.find((f) => f.path.endsWith(ext)).text;
const notices =
  readFileSync("FONT-LICENSES.md", "utf8") +
  ["react", "react-dom", "scheduler", "lucide-react"]
    .map((x) => readFileSync("node_modules/" + x + "/LICENSE", "utf8"))
    .join("\n");
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>dropAI • ${sim ? "Simulador" : marketing ? "Marketing" : "Estúdio de marca"} • demonstração</title><style>body{margin:0;background:#10171f}*{box-sizing:border-box} ${asset(".css")}</style><div id="root"></div><script>${asset(".js").replaceAll("</script", "<\\/script")}</script><template>${notices.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</template></html>`;
writeFileSync(
  resolve(
    process.argv.slice(2).find((x) => !x.startsWith("--")) ||
      (sim
        ? "dropAI-009A.html"
        : marketing
          ? "dropAI-008A.html"
          : "dropAI-007A.html"),
  ),
  html,
);

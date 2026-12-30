// Offline rendering of the actual Hub delivery and stylesheet. The public CI
// runner supplies Chrome. No downloads, dev server, profile or remote requests.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { watchCard } from "../src/agents/monitor.ts";
import type { Row } from "../src/core.ts";

export async function checkDelivery(result: Row) {
  const code = await build({
    stdin: {
      contents: `
      import {PlanView,Draft} from "./src/readiness/PlanPanel.tsx";
      export const boardMarkup = data=> renderToStaticMarkup(createElement(PlanView,{data,read:true}))+renderToStaticMarkup(createElement(Draft));
      import {DossierList} from "./src/agents/DossierList.tsx";
      import {createElement} from "react";
      export const fileMarkup = view => renderToStaticMarkup(createElement(DossierList,{view}));
      import {show} from "./src/Hub.tsx";
      import {renderToStaticMarkup} from "react-dom/server";
      export const render = data => renderToStaticMarkup(show(JSON.stringify(data)));
    `,
      resolveDir: process.cwd(),
    },
    loader: { ".css": "empty" },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
    banner: {
      js:
        'import { createRequire } from "node:module"; const require=createRequire(' +
        JSON.stringify(import.meta.url) +
        ");",
    },
  });
  const { render, fileMarkup, boardMarkup } = await import(
    "data:text/javascript;base64," +
      Buffer.from(code.outputFiles[0].contents).toString("base64")
  );
  const html = render(result);
  const plan = boardMarkup({
    state: {},
    signals: {
      asOf: 1,
      day: "offline",
      usage: {
        settled: 0,
        held: 0,
        remaining: 0,
        monthly: 0,
        monthUsage: 0,
        reserve: 230600,
        calls: 0,
        callCap: 0,
      },
      logistics: { reviewed: 0, steps: 10 },
      research: { count: 0 },
      alerts: [],
      paused: true,
    },
  });
  assert.match(plan, /Plano operacional/);
  assert.match(plan, /Mercado Pago/);
  assert.match(plan, /Stripe/);
  const files = fileMarkup({
    offline: true,
    total: 1,
    asOf: 1,
    held: 0,
    monitor: {
      expired: 0,
      invalid: 0,
      duplicate: 0,
      products: 1,
      flagged: 1,
      nextExpiry: 9000,
    },
    cards: [
      {
        kind: "product",
        name: "Fixture de teste",
        supplier: "Laboratório",
        sku: null,
        revisions: 2,
        monitor: watchCard(
          {
            kind: "product",
            sku: null,
            conflicts: ["varejo"],
            observations: [{ at: 1, until: 9000 }],
          },
          1,
        ),
        conflicts: ["varejo"],
        observations: [
          {
            actor: "MERCURY",
            run: "offline",
            at: 1,
            until: 9000,
            name: "Fixture de teste",
            origin: "sem_prova",
            availability: "sem_prova",
            priceKind: "sem_preco",
            cents: null,
            hosts: ["example.invalid"],
          },
        ],
      },
    ],
  });
  assert.match(files, /Laboratório offline/);
  assert.match(files, /Sem prova comercial/);
  assert.match(files, /seleção bloqueada/);
  assert.match(files, /type="search"/);
  assert.match(files, /Vínculo Shopify N.D/);
  assert.equal(files.match(/<dt>/g)?.length, 15);
  assert.match(
    fileMarkup({
      total: 0,
      held: 0,
      offline: true,
      asOf: 1,
      cards: [],
      monitor: {
        products: 0,
        expired: 1,
        invalid: 0,
        duplicate: 0,
        flagged: 0,
      },
    }),
    /Sem fichas recentes/,
  );
  assert.doesNotMatch(files, /<(?:a |button|img|form)/);
  assert.match(html, /Regra determinística/);
  assert.match(html, /Evidência disponível/);
  assert.equal(html.match(/Recomendação/g)?.length, 4);
  assert.match(html, /sem prova/);
  const legacy = render({ ...result, analysis: undefined });
  assert.ok(
    legacy.includes(result.answer) &&
      !legacy.includes("Verificações sugeridas"),
  );
  const chrome =
    process.env.CHROMIUM ||
    (process.env.GITHUB_ACTIONS === "true" && "google-chrome");
  if (!chrome) return;
  const tmp = mkdtempSync(join(tmpdir(), "dropai-review-"));
  try {
    const path = join(tmp, "review.html");
    const frame =
      "<style>" +
      readFileSync("src/style.css", "utf8") +
      readFileSync("src/agents/control.css", "utf8") +
      readFileSync("src/readiness/report.css", "utf8") +
      '</style><main class="hub"><div class="entry">' +
      html +
      files +
      '</div></main><div class="audit10">' +
      plan +
      "</div>";
    writeFileSync(
      path,
      `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'">
    <body><script>
    for (const width of [390,1440]) {
      const f=document.createElement("iframe");
      f.width=width; f.height=920;
      f.onload=()=>{
        const d=f.contentDocument, s=d.querySelector(".delivery summary");
        if(!s)return;
        s.click();
        if(!s.parentElement.open || !d.querySelector("pre").textContent.includes("anúncio nacional"))return;
        if(d.documentElement.scrollWidth>width || f.contentWindow.innerWidth!==width)return;
        s.click();
        const folders=d.querySelectorAll(".research-files summary");
        if(folders.length!==4)return;
        for(const folder of folders){
          folder.focus();if(d.activeElement!==folder)return;
          folder.click();if(!folder.parentElement.open)return;
        }
        if(!d.querySelector(".research-files li").innerText.includes("Preço N/D"))return;
        if(d.querySelectorAll(".triage dl dt").length!==15 || d.querySelectorAll(".triage-rule").length!==7)return;
        const roadmap=d.querySelector(".roadmap");
        if(roadmap.querySelectorAll(".auditChoices button").length!==9 || roadmap.querySelectorAll("details").length!==11)return;
        const draft=d.querySelector(".draft-cash summary");draft.click();
        if(!draft.parentElement.open || d.querySelectorAll(".draft-cash input[disabled]").length!==7)return;
        const rows=[...d.querySelectorAll(".grounded li")];
        if(rows.length===4 && rows.every(x=>x.offsetHeight && x.querySelector(".suggestion").innerText.includes("Recomendação")) && d.documentElement.scrollWidth<=width)
          f.setAttribute("data-verified",width);
      };
      f.srcdoc=${JSON.stringify(frame).replaceAll("<", "\\u003c")};
      document.body.appendChild(f);
    }
    </script>`,
    );
    const dom = execFileSync(
      chrome,
      [
        "--headless",
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-component-update",
        "--no-first-run",
        "--disable-sync",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--user-data-dir=" + join(tmp, "profile"),
        "--virtual-time-budget=2500",
        "--dump-dom",
        pathToFileURL(path).href,
      ],
      { encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] },
    );
    for (const width of [390, 1440])
      assert.ok(
        dom.includes('data-verified="' + width + '"'),
        "Layout " + width,
      );
    console.log(
      "11.9 • Chromium • 390/1440 • quatro verificações e evidências sem overflow e fichas com foco, 15 campos, 7 critérios, 9 áreas e rascunho de repasse",
      execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim(),
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}

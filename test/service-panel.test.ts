// React rendered locally. Public CI also exercises confirmation and pause in
// Chrome, inside isolated frames with networking disabled and an API spy.
import { build } from "esbuild";
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { guides } from "../src/operations/service-guides.ts";
import { people } from "../src/team.ts";
test("Atendimento • roteiros, escolha, versão, bloqueios e relatório", async () => {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
    import {createRoot} from "react-dom/client";
    import {flushSync} from "react-dom";
    import {ServicePanel} from "./src/operations/ServicePanel.tsx";
    const root=createRoot(document.querySelector("main")), calls=[];
    const base=JSON.parse(document.querySelector("#fixture").textContent);
    async function api(path,b){
      if(path!=="service-plan")throw Error("denied");
      if(b){
        calls.push(b);
        const g=base.guides.find(x=>x.key===b.topic);
        g.version++;
        g.saved=b.action==="save"?{voice:b.voice,at:Date.now()}:null;
      }
      return structuredClone(base);
    }
    const render=(blocked=false)=>flushSync(()=>root.render(<ServicePanel api={api} blocked={blocked} read={false}/>));
    const find=(s)=>Array.from(document.querySelectorAll("button")).find(x=>x.innerText.includes(s));
    const fits=()=>document.documentElement.scrollWidth<=window.innerWidth;
    const tick=()=>new Promise(r=>setTimeout(r,60));
    async function exercise(){
      render(true);
      find("Abrir plano privado").click();await tick();
      if(!fits()||!find("Guardar rascunho")?.disabled||document.querySelectorAll("nav button").length!==9)return;
      render(false);
      for(const button of document.querySelectorAll("nav button")){
        button.focus();if(document.activeElement!==button)return;
        button.click();await tick();
        if(!fits()||button.getAttribute("aria-pressed")!=="true"||!document.querySelector("blockquote")?.innerText)return;
      }
      find("reversa").click();await tick();
      const voice=document.querySelector("select");
      voice.value="warm";voice.dispatchEvent(new Event("change",{bubbles:true}));await tick();
      if(!document.querySelector("blockquote").innerText.includes("Entendo"))return;
      const save=find("Guardar rascunho");save.click();save.click();await tick();
      if(calls.length!==1||calls[0].action!=="save"||calls[0].topic!=="reverse"||calls[0].voice!=="warm"||!find("Guardar rascunho").disabled)return;
      render(true);
      find("Arquivar").click();await tick();
      if(calls.length!==2||calls[1].action!=="archive"||find("Arquivar"))return;
      document.querySelector("summary").click();await tick();
      find("todos os perfis").click();await tick();
      if(document.querySelectorAll("article").length!==10||!fits())return;
      document.body.dataset.pass=String(window.innerWidth);
    }
    exercise();
  `,
    },
    jsx: "automatic",
    bundle: true,
    minify: true,
    platform: "browser",
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const js = result.outputFiles[0].text;
  assert.doesNotMatch(
    js,
    /A criação de uma etiqueta|Base de tratamento e canal|api\.gubo\.com/,
  );
  const chrome =
    process.env.CHROMIUM ||
    (process.env.GITHUB_ACTIONS === "true" && "google-chrome");
  if (!chrome) return;
  const dir = mkdtempSync(join(tmpdir(), "qa-service-"));
  try {
    const fixture = {
      edition: 1,
      verdict: "NO-GO",
      publication: false,
      transaction: false,
      send: false,
      asOf: 1,
      blocked: false,
      guides: guides([], {}, new Set(people)),
      report: {
        day: "offline",
        profiles: people.map((actor) => ({
          actor,
          enabled: true,
          local: 0,
          offline: 0,
          external: 0,
          unclassified: 0,
          failed: 0,
          overdue: 0,
          entries: 0,
          waiting: 0,
          running: 0,
          estimate: 0,
          held: 0,
          cap: 0,
          alerts: [],
        })),
      },
    };
    const frame =
      "<style>" +
      readFileSync("src/style.css", "utf8") +
      readFileSync("src/operations/ops.css", "utf8") +
      '</style><body><main class="procedures"></main><script id="fixture" type="application/json">' +
      JSON.stringify(fixture).replaceAll("<", "\\u003c") +
      "</script><script>" +
      js.replaceAll("</script", "<\\/script") +
      "</script>";
    const page = join(dir, "panel.html");
    writeFileSync(
      page,
      `<!doctype html><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'">
 <body><script>
 for(const width of [390,1440]){
   const f=document.createElement("iframe");f.width=width;f.height=1100;
   f.onload=()=>{const done=()=>{if(f.contentDocument.body.dataset.pass)f.dataset.result=f.contentDocument.body.dataset.pass};
   new MutationObserver(done).observe(f.contentDocument.body,{attributes:true});done()};
   f.srcdoc=${JSON.stringify(frame).replaceAll("<", "\\u003c")};
   document.body.appendChild(f);
 }
 </script>`,
    );
    const out = execFileSync(
      chrome,
      [
        "--headless",
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        "--no-first-run",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--user-data-dir=" + join(dir, "profile"),
        "--virtual-time-budget=2500",
        "--dump-dom",
        pathToFileURL(page).href,
      ],
      {
        timeout: 30000,
        encoding: "utf8",
        maxBuffer: 6000000,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    for (const w of [390, 1440])
      assert.ok(out.includes('data-result="' + w + '"'), "Atendimento QA " + w);
    console.log(
      "Atendimento QA • Chrome 390/1440 • nove roteiros, pausa, foco, voz, clique duplo, arquivo e dez perfis",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

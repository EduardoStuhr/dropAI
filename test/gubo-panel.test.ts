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

test("1.1 • painel Gubo privado com comandos explícitos e confirmação", async () => {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
    import {createRoot} from "react-dom/client";
    import {flushSync} from "react-dom";
    import {GuboFlowPanel} from "./src/operations/GuboFlowPanel.tsx";
    const root=createRoot(document.querySelector("main")), calls=[];
    const base={enabled:true,create:true,pay:true,price:1234,sku:"TESTE",revision:1,previewAt:Date.now(),next:0,fresh:true,quotes:{},log:[]};
    const render=(patch={},blocked=false)=>flushSync(()=>root.render(<GuboFlowPanel flow={{...base,...patch}} api={async(p,b)=>calls.push({p,b})} refresh={async()=>{}} blocked={blocked}/>));
    const find=(s)=>Array.from(document.querySelectorAll("button")).find(x=>x.innerText.includes(s));
    const fits=()=>document.documentElement.scrollWidth<=window.innerWidth;
    function exercise(){
      render({},true);
      if(!fits()||document.querySelector("button:not(:disabled)"))return;
      render();
      if(document.querySelectorAll(".guboRegions button").length!==5||!fits())return;
      window.confirm=()=>false;
      find("Criar pedido fictício").click();
      if(calls.length)return;
      const state={creationAttempted:true,order:{state:"aguardando_pagamento",total:2234,at:Date.now()}};
      render({...state,paymentAttempt:true});
      if(!find("Consultar pedido")||find("Confirmar pagamento")||find("Criar pedido")||!fits())return;
      render(state);
      window.confirm=()=>true;
      const pay=find("Confirmar pagamento");pay.focus();if(document.activeElement!==pay)return;
      pay.click();pay.click();
      if(calls.length!==1||calls[0].p!=="procedures"||calls[0].b.step!=="pay"||calls[0].b.cents!==2234||calls[0].b.region!==null)return;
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
    /gubo_test_|GUBO_FLOW_TEST_KEY|api\.gubo\.com|00000-400|12345678909/,
  );
  const chrome =
    process.env.CHROMIUM ||
    (process.env.GITHUB_ACTIONS === "true" && "google-chrome");
  if (!chrome) return;
  const dir = mkdtempSync(join(tmpdir(), "qa-flow-"));
  try {
    const frame =
      "<style>" +
      readFileSync("src/style.css", "utf8") +
      readFileSync("src/operations/ops.css", "utf8") +
      '</style><body><main class="procedures"></main><script>' +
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
   f.onload=()=>{f.dataset.result=f.contentDocument.body.dataset.pass||"failed"};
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
      assert.ok(out.includes('data-result="' + w + '"'), "Ensaio Gubo " + w);
    console.log(
      "Gubo QA • Chrome 390/1440 • pausa, foco, cancelamento e clique duplo",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

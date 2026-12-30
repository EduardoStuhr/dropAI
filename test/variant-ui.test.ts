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

import { launchProjection } from "../src/editorial/launch.ts";
import { screenVariants } from "../src/operations/variant-research.ts";
test("51 • IRIS e guia distinguem os prazos do parceiro e a frequência do catálogo", () => {
  for (const path of ["src/agents/OfficialPod.tsx", "GUBO-51.md"]) {
    const text = readFileSync(path, "utf8").replace(/\s+/g, " ");
    for (const clause of [
      "Avaria de transporte ou falta de peças — até 7 dias corridos da entrega no destino",
      "Defeito — até 30 dias da entrega no destino",
      "Se a Gubo exigir a peça para análise, devolver em até 10 dias corridos da solicitação",
      "A marca atende o cliente final e emite a nota fiscal de venda",
      "https://gubo.com.br/termos?doc=termos-de-uso",
      "sincronizar o catálogo uma vez por dia. Nunca consultar a cada pedido.",
      "Uma atualização excepcional exige autorização específica para cotação.",
      "Cinco minutos são o intervalo técnico mínimo entre tentativas",
    ])
      assert.ok(text.includes(clause), path + " • " + clause);
  }
});

test("Triagem e agenda • confirmação, fluxo local e expiração", async () => {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
    import {createRoot} from "react-dom/client";
    import {flushSync} from "react-dom";
    import {GuboPanel} from "./src/operations/GuboPanel.tsx";
    import {OfficialResearch} from "./src/agents/OfficialResearch.tsx";
    import {Pilot} from "./src/agents/Pilot.tsx";
    import {LaunchPanel} from "./src/editorial/LaunchPanel.tsx";
    const root=createRoot(document.querySelector("main")), calls=[];
    const base=JSON.parse(document.querySelector("#fixture").textContent),status={configured:true,quotationOnly:true};
    const attempts=[];
    async function api(path,b){
      if(path!=="procedures")throw Error("denied");
      calls.push(b);
      return base.catalog;
    }
    const render=(paused=false,now=1)=>flushSync(()=>root.render(<>
      <GuboPanel api={api} status={status} paused={paused} read={false}/>
      <Pilot status={{enabled:true,phase:"PRONTO"}} locked={paused} act={async(op,b)=>{attempts.push({op,...b})}}/>
      <div className="ed"><LaunchPanel value={base.launch} now={now}/></div></>));
    const find=(s)=>Array.from(document.querySelectorAll("button")).find(x=>x.innerText.includes(s));
    const fits=()=>document.documentElement.scrollWidth<=window.innerWidth;
    const tick=()=>new Promise(r=>setTimeout(r,70));
    async function exercise(){
      render(true);await tick();
      const opt=document.querySelector("input[type=checkbox]");
      if(!opt.disabled||find("Consultar catálogo").disabled!==true)return;
      if(!find("Autorizar uma busca").disabled||!find("Triar e cotar").disabled)return;
      render();await tick();
      opt.focus();if(document.activeElement!==opt)return;
      opt.click();await tick();
      if(!opt.checked||!find("Testar frete").disabled)return;
      window.confirm=()=>false;
      find("Consultar catálogo").click();
      if(calls.length!==0)return;
      find("Autorizar uma busca").click();
      if(attempts.length)return;
      window.confirm=()=>true;
      const pilot=find("Autorizar uma busca");pilot.click();pilot.click();
      await tick();
      if(attempts.length!==1||attempts[0].op!=="tavilyBasic"||attempts[0].confirmation!=="ONE_BASIC_FREE_ONLY")return;
      const btn=find("Consultar catálogo");btn.click();btn.click();
      await tick();
      if(calls.length!==1||calls[0].confirmation!=="GUBO_CATALOG_TRIAGE_ONCE"||calls[0].scenario!=="catalog")return;
      const summary=document.querySelector(".orderPreview summary");
      summary.click();await tick();
      if(!fits()||!document.body.innerText.includes("TITAN ·")||!document.body.innerText.includes("MERCURY ·"))return;
      find("Ocultar consulta").click();await tick();
      if(document.querySelector(".orderPreview"))return;
      document.querySelector(".launch46 summary").click();await tick();
      const choice=document.querySelector(".launch46 select");choice.value="0";
      choice.dispatchEvent(new Event("change",{bubbles:true}));await tick();
      if(!document.body.innerText.includes("VISION")||!document.body.innerText.includes("FIXTURE-MKT")||!fits()||document.querySelector(".launch46 button"))return;
      render(true,201);await tick();
      if(document.body.innerText.includes("FIXTURE-MKT")||calls.length!==1||!fits())return;
      render();await tick();
      const region=document.querySelector("select");region.value="NE";
      region.dispatchEvent(new Event("change",{bubbles:true}));await tick();
      window.confirm=()=>false;find("Triar e cotar").click();if(calls.length!==1)return;
      window.confirm=()=>true;find("Triar e cotar").click();await tick();
      if(calls.length!==2||calls[1].confirmation!=="GUBO_REGIONAL_TEST_ONCE"||calls[1].scenario!=="NE"||!fits())return;
      const requests=[];
      const production=(paused,level,allowed=true,pod={phase:"DESLIGADO"},shop,review)=>flushSync(()=>root.render(<OfficialResearch
        data={{primary:allowed?[{grant:"lab-only",phase:"PRONTO",enabled:true,rank:2,at:Date.now(),until:Date.now()+60000,excluded:3,receipt:"test-only",url:"https://example.invalid/",entity:"Laboratório"}]:[],control:{paused,scheduled:false,level},pilot:{phase:"INVALIDO",enabled:false},sourcing:{cycle:"2026-12",pilot:1,held:1,reported:1,cap:30,revision:0,status:"PRONTO",options:[{id:"produtos-mesa",actor:"MERCURY",query:"fixture catálogo de mesa"}],history:[]},catalog:pod,shop,review}}
        act={async(op,b)=>{requests.push({op,...b})}} pause={()=>{}}/>));
      production(false,2,false);await tick();
      if(find("Verificar página")||!document.body.innerText.includes("Nenhuma rota autorizada")||!fits())return;
      production(true,2);await tick();
      if(!find("Verificar página").disabled||!find("Confirmar lote").disabled||find("Consultar catálogo oficial")||!fits())return;
      const pending=Array.from(document.querySelectorAll("summary")).find(x=>x.innerText.includes("Ver consultas pendentes"));
      pending.click();await tick();
      if(!document.body.innerText.includes("fixture catálogo de mesa")||requests.length||!fits())return;
      production(false,1);await tick();if(!find("Confirmar lote").disabled)return;
      production(false,2);await tick();
      const topic=document.querySelector("select");topic.value="produtos-mesa";
      topic.dispatchEvent(new Event("change",{bubbles:true}));await tick();
      if(!["fixture catálogo de mesa","variante ainda precisa","zero páginas aceitas"].every(s=>document.body.innerText.includes(s))||requests.length||!fits())return;
      const permission=find("Confirmar lote");
      permission.focus();if(document.activeElement!==permission)return;
      window.confirm=()=>false;permission.click();if(requests.length!==0)return;
      window.confirm=()=>true;permission.click();permission.click();await tick();
      if(requests.length!==1||requests[0].op!=="tavilyBatch"||requests[0].batch!=="produtos-mesa"||requests[0].used!==1||!fits())return;
      const primary=find("Verificar página");
      primary.focus();if(document.activeElement!==primary)return;
      window.confirm=()=>false;primary.click();if(requests.length!==1)return;
      window.confirm=()=>true;primary.click();primary.click();await tick();
      if(requests.length!==2||requests[1].op!=="primaryRead"||requests[1].rank!==2||requests[1].grant!=="lab-only"||requests[1].receipt!=="test-only"||requests[1].url||!fits())return;
      const pod={revision:1,phase:"LIDO",at:Date.now(),until:Date.now()+300000,variants:[{sku:"LAB",boundSku:"LAB-B",available:true,cents:987}],freight:{phase:"SEM_COTACAO",quote:true,sku:"LAB",cep:"01310-100"}};
      production(true,2,false,pod);await tick();
      if(!find("Cotar frete").disabled)return;
      production(false,2,false,pod);await tick();
      const iris=Array.from(document.querySelectorAll("summary")).find(x=>x.innerText.includes("IRIS · Trocas"));
      iris.click();await tick();
      const terms=iris.parentElement.innerText;
      if(!["7 dias corridos","30 dias da entrega","10 dias corridos","nota fiscal de venda"].every(t=>terms.includes(t))||!fits())return;
      iris.click();
      const quote=find("Cotar frete");quote.focus();
      if(document.activeElement!==quote||!document.body.innerText.includes("LAB-B")||!fits())return;
      window.confirm=()=>false;quote.click();if(requests.length!==2)return;
      window.confirm=()=>true;quote.click();quote.click();await tick();
      if(requests.length!==3||requests[2].op!=="quoteFreight"||requests[2].revision!==1||requests[2].sku||requests[2].cep)return;
      production(false,2,false,{...pod,revision:2,freight:{...pod.freight,quote:false,poll:true,phase:"PENDENTE",retryAt:Date.now()+30000,deadline:Date.now()+60000}});await tick();
      if(!find("Consultar cotação pendente").disabled||find("Cotar frete")||!fits())return;
      const read={phase:"SEM_RETRATO",enabled:true,gate:true,revision:0,totals:null};
      production(true,2,false,pod,read);await tick();
      if(!find("Consultar estoque Shopify").disabled||!document.body.innerText.includes("estoque N/D"))return;
      production(false,2,false,pod,read);await tick();
      const button=find("Consultar estoque Shopify");button.focus();
      if(document.activeElement!==button||!fits())return;
      window.confirm=()=>false;button.click();if(requests.length!==3)return;
      window.confirm=()=>true;button.click();button.click();await tick();
      if(requests.length!==4||requests[3].op!=="shopSnapshot"||requests[3].revision!==0||requests[3].confirmation!=="ONE_OFFICIAL_STOCK_SNAPSHOT")return;
      production(false,2,false,pod,{...read,enabled:false,phase:"CONCLUÍDO",until:Date.now()+60000,
        totals:{products:1,variants:1,locations:2,levels:1},
        drafts:[{variant:"41",tracked:true,locations:[{location:"25",active:true,available:0,committed:2},{location:"26",active:false}]}]});
      await tick();
      Array.from(document.querySelectorAll("summary")).find(x=>x.innerText.includes("Estoque por local")).click();await tick();
      if(!document.body.innerText.includes("disponível 0")||!document.body.innerText.includes("disponível N/D")||find("Consultar estoque Shopify")||!fits())return;
      const review={status:"NO-GO",IRIS:{origin:"Shopify Admin · Apps",method:"Relato do operador",reported:"2026-12-30"},
        NEXUS:{finalists:[],shortlist:[]},ATLAS:{pages:1,excluded:1,filtered:[]},
        catalog:{source:"Laboratório",revision:1,at:Date.now(),until:Date.now()+12000},
        cards:[{until:Date.now()+8000,MERCURY:{sku:"LAB",boundSku:"LAB-B"},TITAN:{podAvailable:true},
        APOLLO:{referenceCents:987,acquisitionCents:null,quotedFreightCents:null,paidFreightCents:null,processingCents:null,
        feesCents:null,dutiesCents:null,returnsCents:null,cacCents:null,saleCents:null,landedCents:null},NEXUS:{blockers:["Demanda"]}}]};
      production(true,1,false,pod,read,review);await tick();
      const card=Array.from(document.querySelectorAll("summary")).find(x=>x.innerText.includes("MERCURY · LAB"));
      card.click();await tick();
      if(!document.body.innerText.includes("0 finalistas")||!document.body.innerText.includes("frete por mercado")||!card.parentElement.innerText.includes("aquisição N/D")||requests.length!==4||!fits())return;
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
    /GUBO_TEST_API_KEY|gubo_test_|api\.gubo\.com|OPENAI_API_KEY/,
  );
  const chrome =
    process.env.CHROMIUM ||
    (process.env.GITHUB_ACTIONS === "true" && "google-chrome");
  if (!chrome) return;
  const dir = mkdtempSync(join(tmpdir(), "qa-triage-"));
  try {
    const now = Date.now(),
      row = {
        standardSku: "LAB-PT-M",
        boundSku: "PRIVATE",
        product: "LAB",
        color: "PT",
        size: "M",
        available: true,
        referenceCents: 1200,
      };
    const analysis = screenVariants([row], false, [], now, true);
    const launch = launchProjection([], null, true, 1);
    // Synthetic UI-only sample, never sent to the Worker.
    const fixture = {
      catalog: {
        source: "fixture",
        observedAt: now,
        catalog: { rows: analysis.variants, more: false },
        analysis,
      },
      launch: {
        ...launch,
        cards: [
          {
            name: "FIXTURE-MKT",
            supplier: "LAB",
            sku: null,
            at: 1,
            until: 200,
            agent: "MERCURY",
            ref: "LAB",
            gaps: ["SKU ausente"],
            preparation: ["ORION", "PIXEL", "VISION"].map((actor) => ({
              actor,
              text: "Laboratório",
            })),
          },
        ],
      },
    };
    const frame =
      "<style>" +
      readFileSync("src/style.css", "utf8") +
      readFileSync("src/operations/ops.css", "utf8") +
      readFileSync("src/editorial/editor.css", "utf8") +
      '</style><body><main class="procedures"></main><script id="fixture" type="application/json">' +
      JSON.stringify(fixture).replaceAll("<", "\\u003c") +
      "</script><script>" +
      js.replaceAll("</script", "<\\/script") +
      "</script>";
    checkFrames(chrome, dir, frame);
    console.log(
      "Triagem QA e oficial • Chrome 390/1440 • nível, foco, confirmação, clique duplo, expiração, Shopify por local e NO-GO por recibos",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

function checkFrames(chrome: string, dir: string, frame: string) {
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
    assert.ok(
      out.includes('data-result="' + w + '"'),
      "Chrome " +
        w +
        " • " +
        (out.match(/data-result="[^"]+"/g) ?? []).join(", "),
    );
}

// Exercise the actual Settings page and its fetch wrapper. No remote browser,
// identity, provider or commercial data. The HTTP tests cover the real Worker.
test("56 • painel oficial, seleção, cancelamento e confirmação após releitura", async (t) => {
  const chrome =
    process.env.CHROMIUM ||
    (process.env.GITHUB_ACTIONS === "true" && "google-chrome");
  const { outputFiles } = await build({
    entryPoints: ["src/main.tsx"],
    outdir: "out",
    format: "iife",
    jsx: "automatic",
    bundle: true,
    minify: true,
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const js = outputFiles.find((f) => f.path.endsWith(".js"))!.text;
  const css = outputFiles.find((f) => f.path.endsWith(".css"))!.text;
  assert.ok(js.includes("Confirmar altera"));
  if (!chrome)
    return t.diagnostic("Bundle verificado. Chrome exigido no runner público.");
  const dir = mkdtempSync(join(tmpdir(), "level-56-"));
  try {
    const frame = `<style>${css}</style><body><div id="root"></div><script>
    const posts=[], unexpected=[];
    let level=1, mode="ok", role="Admin", max=2;
    window.confirm=()=>{unexpected.push("native");return false};
    window.scrollTo=()=>{};
    window.fetch=async(path,opt={})=>{
      if(path==="/api/state" && !opt.method)
        return Response.json({official:true,role,level:max,control:{level,paused:true,scheduled:false}});
      if(path!=="/api/control" || opt.method!=="POST" || opt.redirect!=="error") {
        unexpected.push("route");throw Error("denied");
      }
      const body=JSON.parse(opt.body);
      posts.push(body);
      await new Promise(r=>setTimeout(r,20));
      if(mode==="denied")return Response.json({error:"Nível não autorizado"},{status:400});
      if(mode!=="stale")level=body.value;
      return Response.json({ok:mode!=="invalid"});
    };
    </script><script>${js.replaceAll("</script", "<\\/script")}</script><script>
    const tick=()=>new Promise(r=>setTimeout(r,85));
    const button=name=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()===name);
    const selector=()=>document.querySelector("article select");
    const fits=()=>document.documentElement.scrollWidth<=window.innerWidth;
    const choose=async value=>{
      selector().value=String(value);
      selector().dispatchEvent(new Event("change",{bubbles:true}));
      await tick();
    };
    const check=(value,label)=>{if(!value)throw Error(label)};
    const submit=async()=>{
      const btn=button("Confirmar alteração");
      btn.focus();check(document.activeElement===btn,"focus");
      btn.click();btn.click();await tick();
    };
    const status=()=>document.querySelector('article [role="status"]')?.textContent;
    async function verify(){
      await tick();
      if(innerWidth===390){document.querySelector(".menu").click();await tick()}
      button("Configurações").click();await tick();
      check(selector().value==="1" && selector().options.length===2,"initial");
      await choose(2);
      check(posts.length===0 && selector().value==="2" && fits(),"selection");
      button("Cancelar").click();await tick();
      check(posts.length===0 && selector().value==="1" && !button("Confirmar alteração"),"cancel");
      for(const value of [2,1]){
        await choose(value);
        const n=posts.length;
        check(!status() && n===2-value,"before");
        // Changing the DOM after selection must not replace the captured choice.
        selector().value=String(level);
        await submit();
        check(posts.length===n+1 && JSON.stringify(posts[n])===JSON.stringify({key:"level",value}),"duplicate");
        check(status()?.includes("Nível "+value+" confirmado") && selector().value===String(value) && fits(),"readback");
      }
      for(const failure of ["stale","denied","invalid"]){
        mode=failure;await choose(2);await submit();
        check(!status() && document.querySelector('article [role="alert"]') && !button("Confirmar alteração"),failure);
      }
      role="Leitura";document.querySelector('button[aria-label="Atualizar"]').click();await tick();
      check(selector().disabled && !unexpected.length && posts.length===5,"role");
      document.body.dataset.pass=String(innerWidth);
    }
    verify().catch(e=>{document.body.dataset.pass="fail-"+e.message.slice(0,60)});
    </script>`;
    checkFrames(chrome, dir, frame);
    console.log(
      "56 • Chrome 390/1440 • cancelar, 1→2→1, clique duplo, divergência, recusa e perfil",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

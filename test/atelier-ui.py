"""Offline Chromium, real build and handlers through stdin. No remote access."""
import json
import os
from pathlib import Path
from subprocess import PIPE, Popen
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

BASE = "http://localhost:8299/"


def exercise(browser, width):
    node = Popen(["node", "--experimental-strip-types", "test/atelier-ui.mjs"],
                 stdin=PIPE, stdout=PIPE, text=True)
    p = browser.new_page(viewport={"width": width, "height": 932},
                         service_workers="block", reduced_motion="reduce")
    errors, bodies = [], []
    p.set_default_timeout(4000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())

    def route(r):
        u = r.request.url
        path = urlsplit(u).path
        if u.startswith(BASE):
            if path == "/api/state":
                return r.fulfill(json=dict(role="Admin", control=dict(level=2, paused=False, scheduled=False),
                                           realOnly=True, level=2, logs=[]))
            if path in ("/api/sources", "/api/eligibility", "/api/atelier","/api/editorial","/api/procedures","/api/readiness","/api/desk"):
                body = r.request.post_data_json
                if body:
                    bodies.append(body)
                print(json.dumps(dict(path=path[5:],body=body)),file=node.stdin,flush=True)
                v=json.loads(node.stdout.readline())
                return r.fulfill(status=v["status"], json=v["data"])
            if path == "/" or path.startswith("/assets/"):
                return r.fulfill(path=Path("dist") / (path[1:] or "index.html"))
        errors.append(path)
        return r.abort()

    def button(name):
        return p.get_by_role("button", name=name, exact=True)

    def nav(name):
        if button("Menu").is_visible():
            button("Menu").click()
        p.locator("nav").get_by_role("button", name=name, exact=True).click()
        expect(p.locator("article h1")).to_have_text(name)

    def verify(tag):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), tag
        assert not errors,errors
        assert not any(x in p.locator("article").inner_text() for x in
                       ["Pompilu","Véora","VINC·O","DEMO-","R$","US$","base_demo"])
        if tag and os.getenv("PREVIEW_DIR"):
            p.screenshot(path=Path(os.environ["PREVIEW_DIR"])/f"{tag}-{width}.png",full_page=True)
    try:
        p.route("**/*",route)
        p.goto(BASE)
        expect(p.locator("article h1")).to_be_visible()
        nav("Validação comercial")
        expect(p.get_by_text("Sem candidato registrado")).to_be_visible()
        button("Abrir Radar").press("Enter")
        button("Registrar candidato").click()
        button("Revisar e aceitar").click()
        expect(p.get_by_text("Revisada",exact=True)).to_be_visible()
        nav("Validação comercial")
        expect(p.locator(".vrow")).to_have_count(14)
        button("Registrar revisão").click()
        expect(p.get_by_text("Lacunas revisadas · v1")).to_be_visible()
        button("Reprovar").click()
        expect(p.get_by_text("Reprovada · v2")).to_be_visible()
        button("Revogar decisão").click()
        expect(p.get_by_text("Revogada · v3")).to_be_visible()
        verify("matrix")
        nav("Estúdio privado")
        field=p.get_by_label("Nome em estudo")
        expect(field).to_have_value("")
        expect(button("Publicar")).to_be_disabled()
        expect(button("Checkout")).to_be_disabled()
        verify("editorial")
        field.fill("<script>privado</script>")
        expect(p.locator(".at-mast b")).to_have_text("<script>privado</script>")
        expect(p.locator(".atelier script, .atelier img, .atelier form, .atelier a")).to_have_count(0)
        field.fill("")
        for mode in ["Modular","Orgânica","Editorial"]:
            button(mode).press("Enter")
            for view in ["Início","Coleção","Detalhe","Ajuda","Políticas"]:
                button(view).click()
                expect(p.locator(".at-mast span")).to_have_text("RASCUNHO")
                verify(None)
        button("Início").click()
        button("Orgânica").click()
        button("Celular").click()
        button("Oceano").click()
        p.get_by_label("Tipografia").select_option("mono")
        verify("mobile")
        field.fill("privado")
        button("Salvar direção").click()
        expect(p.get_by_text("Direção, paleta",exact=False)).to_be_visible()
        nav("Validação comercial")
        nav("Estúdio privado")
        expect(field).to_have_value("")
        expect(button("Orgânica")).to_have_attribute("aria-pressed","true")
        expect(p.get_by_label("Tipografia")).to_have_value("mono")
        assert "privado" not in json.dumps(bodies)
        assert len(bodies)==6,bodies
        assert set(bodies[-1])=={"version","id","palette","face","direction"}
        verify(None)
        p.get_by_label("Permitir estilo",exact=False).check()
        button("Salvar direção").click()
        expect(p.get_by_text("Direção, paleta",exact=False)).to_be_visible()
        nav("Marketing privado")
        expect(button("Salvar rascunho")).to_be_disabled()
        day=p.get_by_label("Data de revisão")
        day.fill(day.get_attribute("min"))
        p.get_by_label("Formato",exact=True).select_option("reel")
        p.get_by_label("Variável A/B").select_option("ending")
        p.get_by_label("Vincular estilo",exact=False).check()
        expect(p.get_by_text("11–15 s",exact=True)).to_be_visible()
        for label in ["Publicar","Ativar anúncio","Gerar mídia"]:
            expect(button(label)).to_be_disabled()
        verify("brief")
        button("Salvar rascunho").press("Enter")
        expect(button("Aprovar estrutura")).to_be_disabled()
        for box in ["Conferi a origem","Conferi que","Permitir este briefing"]:
            p.get_by_label(box,exact=False).check()
        button("Aprovar estrutura").click()
        expect(p.get_by_text("Uso conceitual permitido",exact=False)).to_be_visible()
        button("Editar como nova versão").click()
        p.get_by_label("Formato",exact=True).select_option("feed")
        expect(p.get_by_label("Variável A/B")).to_have_value("none")
        button("Salvar rascunho").click()
        expect(button("Aprovar estrutura")).to_be_disabled()
        expect(p.get_by_label("Permitir este briefing",exact=False)).not_to_be_checked()
        button("Reprovar briefing").click()
        expect(p.locator(".ed-tag").first).to_have_text("Reprovado")
        verify("plan")
        nav("Pedidos")
        button("Ver procedimentos").press("Enter")
        expect(button("Registrar leitura")).to_be_enabled()
        for heading in ["Origem do pedido","Estoque e reserva","Separação e expedição",
                        "Entrega","Atendimento","Cancelamento","Devolução","Reembolso","Conciliação","Contingência"]:
            p.locator(".proc-menu").get_by_role("button",name=heading,exact=True).click()
            expect(p.locator(".proc-gap b")).to_have_text(["N/D","N/D"])
            assert p.locator(".procedures input, .procedures a, .procedures form").count()==0
            verify(None)
        before=len(bodies)
        button("Registrar leitura").press("Enter")
        button("Revogar registro").click()
        expect(p.get_by_text("v2 · Revisão retirada",exact=False)).to_be_visible()
        assert [x["decision"] for x in bodies[before:]]==["review","revoke"]
        assert all(set(x)=={"id","edition","version","stage","decision"} for x in bodies[before:])
        verify("procedures")
        before=len(bodies)
        button("Testar frete indisponível Gubo").click()
        expect(p.get_by_text("Modo teste confirmado nesta consulta",exact=False)).to_be_visible()
        expect(p.get_by_text("Frete indisponível · cenário documentado",exact=False)).to_be_visible()
        expect(p.get_by_text("DROPAI-ECO-ESS01-ALG-ÚNICO",exact=True)).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert "DROPAI-ECO-ESS01-CRU-U" not in p.locator(".guboPanel").inner_text()
        assert set(bodies[-1])=={"op","id","confirmation","scenario"}
        button("Ocultar consulta Gubo").click()
        expect(p.locator(".guboPanel .orderPreview")).to_have_count(0)
        button("Consultar catálogo Gubo de teste").click()
        expect(p.locator(".guboPanel [role=alert]")).to_contain_text("limite de tentativas ou intervalo")
        print("PASS",width,"Gubo sandbox: catálogo e frete indisponível, sem egress")
        button("Ver exercício dos quatro agentes").click()
        expect(p.get_by_text("checkout-pix-qa-001",exact=False)).to_be_visible()
        expect(p.get_by_text("TESTE EXCLUÍDO",exact=False)).to_be_visible()
        expect(p.get_by_text("REVISÃO HUMANA · NO-GO",exact=True)).to_be_visible()
        expect(p.get_by_text("DUPLICADO · NÃO REPETIR · NO-GO",exact=True)).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        button("Ocultar exercício").click()
        expect(p.get_by_text("Cenários hipotéticos",exact=False)).to_have_count(0)
        print("PASS",width,"exercício Pix privado, quatro agentes e doze hipóteses")
        before=len(bodies)
        button("Consultar metadados de pedidos").click()
        expect(p.locator(".orderMeta")).to_have_count(2)
        expect(p.get_by_text("Teste Shopify • excluído",exact=False)).to_be_visible()
        expect(p.get_by_text("Indeterminado • conferir no Admin e gateway",exact=False)).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert "gid://" not in p.locator(".orderPreview").inner_text()
        assert set(bodies[before])=={"op","id","confirmation"}
        button("Atualizar checklist").click()
        expect(p.locator(".orderPreview")).to_have_count(0)
        button("Consultar metadados de pedidos").click()
        expect(p.locator(".procedures [role=alert]").filter(has_text="limite de tentativas ou intervalo")).to_have_count(1)
        print("PASS",width,"leitura pontual sintética, teste excluído, indefinido e limpeza")
        nav("Prontidão")
        expect(p.get_by_text("NO-GO",exact=True)).to_be_visible()
        expect(p.locator(".audit10 details")).to_have_count(15)
        p.locator(".audit10 summary").first.press("Enter")
        expect(p.get_by_text("Worker · requisição atual",exact=True)).to_be_visible()
        verify("readiness")
        button("Agentes").click()
        expect(p.locator(".auditProfiles b")).to_have_count(10)
        verify(None)
        button("Histórico").click()
        expect(p.get_by_text("Pré REAL ONLY",exact=False)).to_be_visible()
        verify(None)
        button("Diagnóstico CJ").click()
        expect(p.get_by_text("Sonda bloqueada",exact=False)).to_be_visible()
        expect(button("Confirmar sonda única · 10 pontos")).to_have_count(0)
        verify("diagnostic")
        with p.expect_download() as file:
            button("Exportar JSON").click()
        audit=json.loads(file.value.path().read_text())
        assert audit["verdict"]=="NO-GO" and audit["release"] is False
        assert len(audit["profiles"])==10 and len(audit["areas"])==15 and [x["op"] for x in bodies[before:]]==["readOrders","readOrders"]
        assert not errors,errors
        nav("Mesa e tech")
        expect(p.get_by_text("Sem rascunhos vinculados",exact=False)).to_be_visible()
        verify("desk")
        button("Abrir pesquisa").click()
        from datetime import datetime,timezone,timedelta
        br=(datetime.now(timezone.utc)-timedelta(hours=4)).strftime("%Y-%m-%dT%H:%M")
        p.get_by_label("SKU da variante").fill("LAB-31")
        indexed=width==390
        p.get_by_label("Origem e método").select_option("listing")
        p.get_by_label("URL pública").fill("https://eur.cjdropshipping.com/product/kit-lab-11-in-1-p-2000000000000000002.html" if indexed else "https://cjdropshipping.com/product/stand-lab-360-p-1000000000000000001.html")
        p.get_by_label("Observado em Brasília").fill(br)
        p.get_by_label("Anúncio em USD").fill("1,45" if indexed else "1,74")
        button("Adicionar fonte").click()
        p.get_by_label("Origem e método").nth(1).select_option("index" if indexed else "analog")
        p.get_by_label("URL pública").nth(1).fill("https://www.mercadolivre.com.br/p/MLB10000000" if indexed else "https://www.magazineluiza.com.br/suporte-de-mesa-360o-lab/p/ab90xy6f5z/te/spcl/")
        p.get_by_label("Observado em Brasília").nth(1).fill(br)
        p.get_by_label("Índice em BRL" if indexed else "Preço em BRL").fill("18,41" if indexed else "34,90")
        button("Salvar para revisão").press("Enter")
        p.get_by_label("Conferi a transcrição",exact=False).check()
        expect(p.get_by_text("sem equivalência confirmada",exact=False)).to_be_visible()
        expect(p.locator('[name="comparable"]')).to_have_count(0)
        expect(p.locator('[name="share"]')).not_to_be_checked()
        button("Registrar revisão da observação").click()
        p.get_by_label("ID numérico do produto",exact=False).fill("12345")
        p.get_by_label("Criação manual",exact=False).fill(br)
        p.get_by_label("Conferi o comprovante",exact=False).check()
        button("Vincular rascunho existente").click()
        expect(p.get_by_text("Rascunho confirmado na leitura",exact=False)).to_be_visible()
        expect(p.get_by_text("CONFIGURAÇÃO OBSERVADA · REVISÃO NECESSÁRIA",exact=True)).to_be_visible()
        expect(p.get_by_text("bloqueio efetivo do checkout não verificados",exact=False)).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(p.get_by_text("Diferença entre preços",exact=False)).to_have_count(0)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        button("Vitrine privada").click()
        button("Explorar coleção").click()
        p.get_by_text("Ver ficha e brief",exact=False).click()
        expect(p.get_by_text("Reel · roteiro de 15 segundos")).to_be_visible()
        assert not p.locator(".deskStore img, .deskStore a, .deskStore form").count()
        assert "999.99" not in p.locator(".deskStore").inner_text()
        verify("private-card")
        button("Pesquisa por SKU").click()
        button("Revogar").click()
        expect(p.get_by_text("LAB-31 · Revogado")).to_be_visible()
        # Second candidate is purely synthetic; no real catalog access is used.
        p.get_by_label("SKU da variante").fill("LAB-34")
        p.get_by_label("Origem e método").select_option("national")
        p.get_by_label("URL pública").fill("https://www.c7drop.com.br/produto/objeto-laboratorio-1234")
        p.get_by_label("Observado em Brasília").fill(br)
        p.get_by_label("Preço anunciado em BRL",exact=False).fill("13,72")
        p.get_by_label("Disponibilidade anunciada").select_option("announced")
        p.get_by_label("Unidades anunciadas").fill("17")
        p.get_by_label("UF do CEP público consultado").select_option("ES")
        p.get_by_label("Frete anunciado para uma unidade",exact=False).fill("9,15")
        p.get_by_label("Prazo anunciado",exact=False).fill("8")
        p.get_by_label("Taxa por pedido",exact=False).fill("0")
        p.get_by_label("Embalagem por pedido",exact=False).fill("0,50")
        p.get_by_label("Taxa de emissão NF anunciada",exact=False).fill("2,75")
        p.get_by_label("Emissor de NF anunciado").select_option("supplier")
        p.get_by_label("Tipo de embalagem anunciado").select_option("neutral")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        button("Adicionar fonte").click()
        p.get_by_label("Origem e método").nth(1).select_option("national")
        p.get_by_label("URL pública").nth(1).fill("https://droyp.com.br/produtos/9990000000001")
        p.get_by_label("Observado em Brasília").nth(1).fill(br)
        p.get_by_label("Preço anunciado em BRL",exact=False).nth(1).fill("12,41")
        p.get_by_label("Disponibilidade anunciada").nth(1).select_option("announced")
        p.get_by_label("Mensalidade anunciada",exact=False).nth(1).fill("12,34")
        button("Salvar para revisão").click()
        nrow=p.locator(".deskRow").filter(has_text="LAB-34")
        expect(nrow.get_by_text("Custo entregue parcial anunciado:",exact=False).first).to_contain_text("23,37")
        expect(nrow.get_by_text("Custo entregue parcial anunciado:",exact=False).nth(1)).to_contain_text("N/D")
        expect(nrow.get_by_text("EAN e NCM pendentes",exact=False).first).to_be_visible()
        nrow.get_by_label("Conferi a transcrição",exact=False).check()
        nrow.locator('[name="share"]').check()
        nrow.get_by_role("button",name="Registrar revisão da observação").click()
        expect(nrow.get_by_text("Foco dos agentes",exact=False)).to_be_visible()
        nrow.get_by_role("button",name="Revisar fontes").click()
        expect(p.get_by_label("Frete anunciado para uma unidade",exact=False).first).to_have_value("9.15")
        expect(p.get_by_label("Mensalidade anunciada",exact=False).nth(1)).to_have_value("12.34")
        button("Cancelar edição").click()
        nrow.get_by_role("button",name="Revogar",exact=True).click()
        expect(p.get_by_text("LAB-34 · Revogado")).to_be_visible()
        print("PASS",width,"C7 e Droyp sintéticos, custos parciais, revisão, foco e retirada")
        button("Vitrine privada").click()
        expect(p.get_by_text("Sem rascunhos vinculados",exact=False)).to_be_visible()
        assert not errors, errors
        print("PASS",width,"pesquisa privada, conferência, DRAFT sintético, ficha e revogação")
        print("PASS",width,"NO-GO, dez agentes, diagnóstico bloqueado e exportação privada sem envio")
        print("PASS",width,"procedimentos, revisão e retirada sem pedidos ou efeitos externos")
        print("PASS",width,"agenda, roteiro, estilo, revisão e renovação de consentimento")
        print("PASS",width,"matriz, decisões, cinco páginas × três direções, histórico e zero egress")
    finally:
        p.close()
        node.stdin.close()
        node.wait(timeout=4)


with sync_playwright() as driver:
    browser=driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    print("Chromium",browser.version)
    for width in [390,1440]:
        exercise(browser,width)
    browser.close()

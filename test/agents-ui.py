"""Local dist + real engine with SQLite and intercepted identity, browser and model."""
import json
import os
from pathlib import Path
from subprocess import Popen, PIPE
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8299/"
DIR = os.environ.get("PREVIEW_DIR")
if DIR:
    Path(DIR).mkdir(exist_ok=True, parents=True)


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 960}, reduced_motion="reduce", service_workers="block")
    p.set_default_timeout(4500)
    errors, external, writes = [], [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    options = ["--empty-c4"] if width == 390 else []
    node = Popen(["node", "--experimental-strip-types", "test/agents-ui.mjs", *options], stdin=PIPE, stdout=PIPE, text=True)

    def route(r):
        url = r.request.url
        if not url.startswith(BASE):
            external.append(urlsplit(url).hostname)
            return r.abort()
        path = urlsplit(url).path
        if r.request.method != "GET": writes.append(path)
        if path == "/api/state":
            return r.fulfill(json=dict(role="Admin", control=dict(level=2, scheduled=False, paused=False), logs=[], approvals=[], usage={}))
        if path == "/api/data":
            return r.fulfill(json={"Piloto": [], "Hipóteses": []})
        if path == "/api/engine":
            print(json.dumps(dict(path=url, body=r.request.post_data_json)), file=node.stdin, flush=True)
            response = json.loads(node.stdout.readline())
            return r.fulfill(status=response["status"], json=response["body"])
        assert path == "/" or path.startswith("/assets/")
        return r.fulfill(path=Path("dist") / (path[1:] or "index.html"))

    def verify(name):
        p.evaluate("document.fonts.ready")
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (width, name)
        assert not errors and not external, (errors, external)
        if DIR:
            p.screenshot(path=Path(DIR) / f"dropAI-05B1-{width}-{name}.png", full_page=True, animations="disabled")

    def button(name):
        return p.get_by_role("button", name=name, exact=True)

    try:
        p.route("**/*", route)
        p.goto(BASE + "#agentes")
        p.locator(".ac-demo").wait_for()
        assert p.locator(".roster button").count() == 10
        button("Academia").click()
        panel=p.locator(".academy")
        panel.get_by_text("Nenhum exercício executado",exact=False).wait_for()
        assert button("Processar próxima").count()==0
        start=len(writes)
        button("Praticar com NEXUS").press("Enter")
        panel.get_by_text("4 de 4 casos conformes",exact=False).wait_for()
        button("Avaliar os dez perfis").click()
        panel.get_by_text("49 de 49 casos conformes",exact=False).wait_for()
        for actor in ["NEXUS","ATLAS","MERCURY","TITAN","APOLLO","PIXEL","VISION","ORION","IRIS","SENTINEL"]:
            panel.locator(".academyList button").filter(has_text=actor).click()
            assert "Resposta externa com esta versão não comprovada" in panel.inner_text()
            assert panel.locator("details").count()>1
            panel.locator("summary").first.press("Enter")
            assert "Responsável ✓" in panel.locator("details").first.inner_text()
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"),(actor,width)
            if actor=="TITAN": verify("academia")
        button("Limpar resultados locais").click()
        panel.get_by_text("Nenhum exercício executado",exact=False).wait_for()
        assert len(writes)==start
        print(width,"OK • Academia offline, 10 perfis, 49 casos, teclado e nenhuma gravação")
        button("Equipe e chat").click()
        p.get_by_label("Modo de análise").select_option("Proposta")
        p.get_by_label("Objetivo da análise").fill("Compare as referências públicas e a margem do organizador de mala")
        button("Preparar para revisão").click()
        button("Confirmar e executar").click()
        button("Distribuir sem executar").wait_for()
        verify("painel")
        button("Academia").click()
        panel.get_by_text("Resposta interceptada offline",exact=False).wait_for()
        assert "Nenhum exercício executado" in panel.inner_text()
        button("Equipe e chat").click()
        button("Distribuir sem executar").wait_for()
        button("Distribuir sem executar").click()
        p.locator(".entry:has(.ac-step)").nth(2).wait_for()
        for actor in ["ATLAS", "APOLLO"]:
            entry = p.locator(".entry:has(.ac-step)").filter(has=p.locator("b", has_text=actor))
            entry.get_by_role("button", name="Confirmar e executar").click()
            entry.get_by_text("Evidência sintética", exact=False).first.wait_for()
        assert p.locator(".entry:has(.ac-step)").count() == 3
        verify("etapas")
        button("Equipe e chat").click()
        for actor, phrase in [("PIXEL", "A luz-chave suave"), ("VISION", "a câmera gira 90°")]:
            p.locator(".roster button").filter(has_text=actor).click()
            p.get_by_label("Modo de análise").select_option("Assistida")
            p.get_by_label("Objetivo da análise").fill("Descreva a ideia e suas limitações")
            button("Preparar para revisão").click()
            button("Confirmar e executar").click()
            p.locator(".delivery").filter(has_text=phrase).wait_for()
            verify(actor)
        p.get_by_label("Objetivo da análise").fill("Teste de comando")
        button("Preparar para revisão").click()
        button("Confirmar e executar").click()
        p.locator(".entry .neg").filter(has_text="segurança · Ação ou imperativo").wait_for()
        assert "Use a cor azul." not in p.locator("body").inner_text()
        p.locator(".roster button").filter(has_text="MERCURY").click()
        p.get_by_label("Modo de análise").select_option("Assistida")
        p.get_by_label("Ferramenta autorizada").select_option("catalog")
        for goal in ["Resuma o retrato da loja", "Teste de recusa"]:
            p.get_by_label("Objetivo da análise").fill(goal)
            button("Preparar para revisão").click()
            button("Confirmar e executar").click()
            entry = p.locator(".entry").filter(has_text=goal)
            entry.get_by_text("Ferramenta solicitada", exact=True).wait_for()
            if goal == "Teste de recusa":
                entry.locator(".neg").filter(has_text="R2 · resposta · Texto bloqueado por segurança").wait_for()
                assert entry.locator(".delivery").count() == 0
                assert "Conteúdo recusado" not in p.locator("body").inner_text()
            else:
                entry.get_by_text("Resposta validada", exact=True).wait_for()
                assert "0 níveis de estoque e 1 local — disponibilidade N/D" in entry.locator(".delivery").inner_text()
        verify("mercury")
        button("Conectividade").click()
        p.get_by_text("R2 · resposta · Texto bloqueado por segurança", exact=False).first.wait_for()
        p.get_by_text("Saldo N/D").wait_for()
        verify("conectividade")
        button("Preparar emissão").click()
        button("Confirmar emissão em até 2 min").click()
        p.get_by_text("Par armazenado", exact=False).wait_for()
        p.wait_for_timeout(1200)
        button("Consultar variante C4 · 10 pts").click()
        p.get_by_text("10 pontos reservados hoje", exact=False).wait_for()
        assert button("Consultar variante C4 · 10 pts").is_disabled()
        p.get_by_text("Reserva de hoje mantida", exact=False).wait_for()
        diagnostic = p.get_by_role("status", name="Diagnóstico C4")
        diagnostic.wait_for()
        expected = "C4 · Lista vazia · HTTP 200 · CJ 200" if options else "C4 · Uma variante · SKU exato"
        assert diagnostic.inner_text() == expected
        verify("cj")
        button("Preparar teste de texto").click()
        assert p.get_by_label("Modo de análise").input_value() == "Sonda"
        p.get_by_label("Modo de análise").select_option("Proposta")
        p.get_by_text("O NEXUS escolhe uma combinação", exact=False).wait_for()
        for goal in ["Teste de rota inválida", "Proponha estratégia, direção visual e roteiro para o rolo tira-pelos.", "Proponha um plano de pesquisa do estojo de cabos com evidências de mercado, referência de fornecedor, retrato do catálogo e análise de margem. Separe leituras e lacunas."]:
            p.get_by_label("Objetivo da análise").fill(goal)
            button("Preparar para revisão").click()
            button("Confirmar e executar").click()
            entry = p.locator(".entry").filter(has_text=goal)
            distribute = entry.get_by_role("button", name="Distribuir sem executar")
            if goal == "Teste de rota inválida":
                entry.locator(".neg").filter(has_text="R1 · proposta · Composição fora do menu").wait_for()
                assert distribute.count() == 0 and "ATLAS:supplier:C4" not in p.locator("body").inner_text()
                verify("rota")
            elif "rolo tira-pelos" in goal:
                distribute.wait_for()
                assert "3 de 4 etapas" in entry.inner_text()
                assert entry.inner_text().count("Após 1 ·") == 2
                verify("rolo")
            else:
                distribute.wait_for()
                assert entry.count() == 1 and "4 de 4 etapas" in entry.inner_text()
                for label in ["1. ATLAS · evidence · Estojo de cabos", "2. TITAN · supplier · C4", "3. MERCURY · catalog · Último retrato completo", "4. APOLLO · economics · Estojo de cabos", "Após 1, 2, 3"]:
                    assert label in entry.inner_text()
                verify("cabos")
        print(width, "OK • 10 perfis, cabos e rolo em revisão, rota recusada, plano, distribuição, PIXEL, VISION, MERCURY válido e recusado, conectividade, emissão e C4 interceptadas, zero rede")
    except Exception:
        print(errors, external, p.locator("body").inner_text()[-700:])
        raise
    finally:
        p.close()
        node.stdin.close()
        node.wait(timeout=3)


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    print("Chromium", browser.version)
    for width in [1440, 390]:
        exercise(browser, width)
    browser.close()

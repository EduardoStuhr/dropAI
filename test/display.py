"""Built UI. All HTTP intercepted, including failed Shopify confirmation. No provider."""
import os
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

BASE = "http://localhost:8299/"


def exercise(browser, width):
    page = browser.new_page(viewport=dict(width=width, height=940),
                            reduced_motion="reduce", service_workers="block")
    page.set_default_timeout(3500)
    errors, requests, posts = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    state = dict(role="Admin", control=dict(level=2, scheduled=False, paused=True),
                 level=2, realOnly=True, logs=[], shop=None, sync=dict(
                     allowed=False, messages=["Pausa global ativa.", "Leitura Shopify desligada por configuração."]))

    def route(r):
        req = r.request
        path = urlsplit(req.url).path
        requests.append(path)
        if req.url.startswith(BASE):
            if path == "/api/state":
                return r.fulfill(json=state)
            if path == "/api/sources":
                return r.fulfill(json=dict(rows=[], topics=["mala","cabos","rolo"], warnings=[], logistics=dict(used=0), c4=dict(state="Sem leitura")))
            if path == "/api/shop":
                k = parse_qs(urlsplit(req.url).query)["kind"][0]
                assert k in ("locations", "levels", "variants", "products")
                items = [{"name": "Local de teste", "isActive": True}] if k == "locations" else []
                return r.fulfill(json=dict(items=items, more=False))
            if path == "/api/run":
                posts.append(req.post_data_json)
                return r.fulfill(status=409, json=dict(error="Shopify HTTP 403"))
            if path == "/" or path.startswith("/assets/"):
                return r.fulfill(path=Path("dist") / (path[1:] or "index.html"))
        errors.append(path)
        r.abort()

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def verify(label):
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (label, width)
        assert not errors, errors

    def nav(label):
        if button("Menu").is_visible():
            button("Menu").click()
        page.locator("nav").get_by_role("button", name=label, exact=True).click()
        expect(page.locator("article h1")).to_have_text(label)
        verify(label)

    page.route("**/*", route)
    page.goto(BASE)
    expect(page.locator(".kpi strong")).to_have_text(["N/D"] * 4)
    state["shop"] = dict(run="offline-test", origin="sincronizado", at=1784567890000,
                         totals=dict(products=0, variants=0, levels=0, locations=1),
                         policy=dict(locations=True), last=dict(state="complete", pages=5, points=39))
    button("Atualizar").click()
    expect(page.locator(".kpi strong")).to_have_text(["0", "0", "0", "1"])
    for label in ["Catálogo Shopify", "Locais", "Estoque"]:
        nav(label)
        expect(button("Iniciar leitura")).to_be_disabled()
        expect(page.get_by_text("Leitura Shopify desligada", exact=False)).to_be_visible()
        expect(page.get_by_text("Carregando retrato…")).to_have_count(0)
        verify(label)
        if label == "Locais":
            expect(page.get_by_text("Local de teste")).to_be_visible()
        if os.environ.get("PREVIEW_DIR") and label == "Estoque":
            page.screenshot(path=Path(os.environ["PREVIEW_DIR"]) / f"stock-{width}.png", full_page=True)
    n = len(requests)
    nav("Pedidos")
    expect(page.get_by_text("Pedidos não integrados", exact=False)).to_be_visible()
    expect(button("Iniciar leitura")).to_have_count(0)
    assert n == len(requests) and not posts
    nav("Calculadora")
    fields = page.locator(".fields input")
    assert fields.count() == 19
    for i in range(fields.count()):
        expect(fields.nth(i)).to_have_value("")
        fields.nth(i).fill("1" if i == 0 else "10" if i == 1 else "0")
    expect(page.get_by_text("Receita efetiva mensal")).to_be_visible()
    button("Limpar campos").click()
    expect(page.get_by_text("Preencha todos", exact=False)).to_be_visible()
    for label in ["Inteligência de mercado", "Radar de produtos", "Concorrentes", "Fornecedores",
                  "Financeiro", "Automações", "Aprovações", "Relatórios", "Logs e auditoria", "Configurações"]:
        nav(label)
    nav("Estoque")
    state["sync"] = dict(allowed=True, messages=[])
    state["control"]["paused"] = False
    button("Atualizar").click()
    expect(button("Iniciar leitura")).to_be_enabled()
    button("Iniciar leitura").press("Enter")
    expect(page.get_by_role("alert")).to_have_text("Shopify HTTP 403")
    assert len(posts) == 1 and posts[0]["actor"] == "Shopify" and posts[0]["page"] == 0
    verify("erro")
    print("PASS", width, "interceptado, N/D, retrato, gates, pedidos, calculadora, teclado, erro sem retry")
    page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    print("Chromium", browser.version)
    for size in (390, 1440):
        exercise(browser, size)
    browser.close()

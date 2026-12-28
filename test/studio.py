"""007A. Playwright + Chromium. Local file and Vite build with intercepted APIs only."""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8299/"
FILE = Path(sys.argv[1]).resolve().as_uri()
DIR = os.environ.get("PREVIEW_DIR")
if DIR:
    Path(DIR).mkdir(parents=True, exist_ok=True)


def layout(p, c, page):
    p.locator(".studio.look-" + c + " h1").wait_for()
    p.evaluate("document.fonts.ready")
    width = p.viewport_size["width"]
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), (c, page, width)
    assert p.evaluate("!document.documentElement.dataset.typeFallback")
    assert p.locator("form,textarea,iframe,img,video,audio").count() == 0
    assert p.locator("input:not([type=search])").count() == 0
    assert p.locator("a:not([href^='#'])").count() == 0
    assert p.locator(".object-art:not([aria-label])").count() == 0
    assert not p.locator("body").get_by_text("R$", exact=False).count()
    assert p.locator(".s-seal").evaluate(
        "s=>s.innerText.includes('DEMONSTRAÇÃO') && s.getBoundingClientRect().bottom===innerHeight")
    if DIR and width in (390, 1440) and page:
        p.screenshot(path=Path(DIR) / f"{c}-{page}-{width}.png", animations="disabled")


def view(browser, w, h):
    p = browser.new_page(viewport={"width": w, "height": h}, reduced_motion="reduce",
                         service_workers="block")
    p.set_default_timeout(4500)
    errors = []
    p.on("pageerror", lambda _: errors.append("page error"))
    p.on("request", lambda r: errors.append("network") if not r.url.startswith("file:") else None)
    p.route("**/*", lambda r: r.continue_() if r.request.url.startswith("file:") else r.abort())

    def go(c, path):
        p.goto(FILE + "#estudio/" + c + "/" + path)
        p.wait_for_function("x=>document.querySelector('.studio.look-'+x+' [role=main]')===document.activeElement", arg=c)

    def nav(i):
        menu = p.locator(".s-menu")
        if menu.is_visible():
            menu.click()
            p.keyboard.press("Escape")
            assert menu.evaluate("el=>document.activeElement===el")
            menu.click()
        p.locator("#links a").nth(i).click()

    for c in "ABC":
        go(c, "inicio")
        p.locator(".s-hero").wait_for()
        layout(p, c, "inicio")
        p.keyboard.press("Tab")
        assert p.locator(".s-logo").evaluate("e=>e===document.activeElement && getComputedStyle(e).outlineStyle!=='none'")
        if c == "B":
            p.locator(".index-list button").last.click()
            assert p.locator(".index-list a").get_attribute("href").endswith("/rolo")
        p.locator(".s-faq summary").first.click()
        assert p.locator(".s-faq details[open]").count() == 1
        assert p.locator(".s-seal").evaluate("e=>e.getBoundingClientRect().bottom===innerHeight")
        p.locator(".s-categories a").first.click()
        p.locator(".s-filters").wait_for()
        assert p.locator(".s-product").count() == 1
        p.get_by_role("button", name="Todos").click()
        p.get_by_role("searchbox").fill("zz")
        p.get_by_role("button", name="Limpar filtros").click()
        assert p.locator(".s-product").count() == 4
        assert p.locator(".s-toggle a").first.get_attribute("href").endswith("/catalogo")
        layout(p, c, "catalogo")
        for item in ("mala", "cabos", "rolo", "dupla"):
            p.locator(".s-product.p-" + item).press("Enter")
            p.locator(".s-gallery .p-" + item).wait_for()
            layout(p, c, item)
            p.locator(".s-views button").nth(2).click()
            zoom = p.locator(".s-gallery .s-figure button")
            zoom.click()
            assert zoom.get_attribute("aria-pressed") == "true"
            zoom.click()
            p.locator(".s-info details a").click()
            p.locator(".s-source").first.wait_for()
            layout(p, c, None)
            p.go_back()
            p.locator(".s-detail").wait_for()
            p.go_back()
            p.locator(".s-filters").wait_for()
        for i, label in [(3, "Sobre"), (4, "Ajuda e contato")]:
            nav(i)
            p.get_by_role("heading", name=label).first.wait_for()
            layout(p, c, None)
        nav(1)
        p.locator(".s-filters").wait_for()
        p.locator(".studio-bar a[href$='/revisao']").click()
        p.locator(".s-check").wait_for()
        layout(p, c, "revisao")
        if w in (390, 1440):
            p.locator(".s-check select").nth(2).evaluate("x=>x.scrollIntoView({block:'center'})")
            layout(p, c, "controles")
        p.locator("select").first.select_option(index=4)
        assert p.locator(".s-check a").get_attribute("href").endswith("/cabos")
        for i in range(1, 4):
            p.locator("select").nth(i).select_option(index=1)
        assert p.get_by_role("button", name="Registrar revisão").is_disabled()
        assert not errors, errors
        print("PASS", w, c)
    p.locator(".studio-bar a[href$='/comparar']").click()
    p.locator(".s-comparison").wait_for()
    layout(p, "C", "comparar")
    for i in (1, 2):
        p.locator(".desk-switch button").nth(i).click()
        layout(p, "C", "sistema" if i == 1 else "textos")
    p.locator(".s-board .desk-go").first.click()
    p.locator(".look-A .s-hero").wait_for()
    p.locator(".s-toggle a").nth(2).click()
    p.locator(".look-C .joy").wait_for()
    assert not errors
    p.close()


def integrated(browser):
    p = browser.new_page(viewport={"width": 390, "height": 844}, service_workers="block")
    p.set_default_timeout(4500)
    errors, history = [], []
    p.on("pageerror", lambda _: errors.append("page error"))
    state = "anonymous"

    def route(r):
        path = r.request.url.removeprefix(BASE).split("?")[0]
        if not r.request.url.startswith(BASE):
            errors.append("external")
            return r.abort()
        if path == "api/design" and state == "owner" and r.request.method == "POST":
            history.append(dict(r.request.post_data_json, seq=1, reviewer="Titular 01", at=1))
            return r.fulfill(json={"recorded": True})
        if r.request.method != "GET":
            errors.append("unexpected write")
            return r.abort()
        if path == "api/state":
            if state == "anonymous":
                return r.fulfill(status=401, json={})
            return r.fulfill(json={"role": "Admin", "control": {"paused": False, "level": 1},
                                   "logs": [], "approvals": [], "usage": {}})
        if path == "api/data":
            return r.fulfill(json={"Piloto": [], "Hipóteses": []})
        if path == "api/review":
            return r.fulfill(json={"day": "2026-12-28", "revision": "006A.1", "seq": {},
                                   "history": [], "reasons": [], "authorized": False})
        if path == "api/design":
            if state == "error":
                return r.fulfill(status=500, json={})
            return r.fulfill(json={"revision": "007A.1", "authorized": state == "owner",
                                   "history": history})
        file = (Path("dist") / (path or "index.html")).resolve()
        if file.is_relative_to(Path("dist").resolve()) and file.is_file():
            return r.fulfill(path=file)
        errors.append("unexpected path")
        return r.abort()

    p.route("**/*", route)
    p.goto(BASE + "#estudio/A/revisao")
    p.locator(".login input").first.wait_for()
    assert not p.locator(".studio").count()
    state = "viewer"
    p.goto(BASE)
    p.reload()
    p.locator(".studio-entry").first.click()
    p.locator(".s-comparison .desk-go").first.click()
    p.locator(".s-hero").wait_for()
    layout(p, "A", None)
    p.locator(".studio-bar a[href$='/revisao']").click()
    p.get_by_text("Somente leitura.", exact=False).wait_for()
    register = p.get_by_role("button", name="Registrar revisão")
    for i in range(1, 4):
        p.locator("select").nth(i).select_option(index=3)
    assert register.is_disabled()
    state = "error"
    refresh = p.get_by_role("button", name="Atualizar histórico")
    refresh.click()
    p.get_by_role("alert").wait_for()
    assert register.is_disabled()
    state = "owner"
    refresh.click()
    p.get_by_text("identidade verificada", exact=False).wait_for()
    register.click()
    p.get_by_text("Área encerrada", exact=False).wait_for()
    assert register.is_disabled() and len(history) == 1 and not errors, errors
    p.get_by_role("link", name="Voltar ao painel").click()
    p.locator(".studio-entry").first.wait_for()
    print("PASS integrated local mock")
    p.close()


with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    print("Chromium", browser.version)
    for width, height in [(390, 844), (768, 1024), (1024, 820), (1440, 900)]:
        view(browser, width, height)
    integrated(browser)
    browser.close()

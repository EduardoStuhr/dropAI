"""Offline visual checks. Use only a generated HTML and a local build with synthetic API."""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

FILE = Path(sys.argv[1]).resolve().as_uri()
BASE = "http://localhost:8299/"
DIR = os.getenv("PREVIEW_DIR")
if DIR:
    Path(DIR).mkdir(parents=True, exist_ok=True)


def verify(p, name=None):
    p.evaluate("document.fonts.ready")
    width = p.viewport_size["width"]
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, name)
    assert not p.evaluate("document.documentElement.dataset.typeFallback")
    assert not p.locator("form,iframe,video,audio,textarea,a:not([href^='#'])").count()
    assert p.locator(".m-foot").evaluate("e=>e.getBoundingClientRect().bottom===innerHeight")
    for card in p.locator(".m-print").all():
        assert "DEMO" in card.get_attribute("aria-label")
        assert card.evaluate("""e=>{
          const q=s=>e.querySelector(s).getBoundingClientRect();
          const t=q('.m-line strong'), box=e.getBoundingClientRect();
          return t.left>=box.left && t.right<=box.right && t.bottom<q('.m-imprint').top
        }"""), (name, width)
    if DIR and name and width in (390, 1440):
        p.screenshot(path=Path(DIR) / f"{width}-{name}.png", animations="disabled")


def button(p, name):
    return p.get_by_role("button", name=name, exact=True).first


def tab(p, i):
    p.locator(".mk nav button").nth(i).click()


def offline(browser, width, height):
    p = browser.new_page(viewport={"width": width, "height": height},
                         reduced_motion="reduce", service_workers="block")
    p.set_default_timeout(4000)
    errors = []
    p.on("pageerror", lambda _: errors.append("page"))
    p.on("request", lambda r: errors.append("network") if not r.url.startswith("file:") else None)
    p.route("**/*", lambda r: r.continue_() if r.request.url.startswith("file:") else r.abort())
    p.goto(FILE)
    p.locator(".m-posters").wait_for()
    assert "connect-src 'none'" in p.locator("meta[http-equiv]").get_attribute("content")
    verify(p, "criacao")
    p.keyboard.press("Tab")
    assert p.evaluate("document.activeElement.tagName==='SELECT' && getComputedStyle(document.activeElement).outlineStyle!=='none'")
    for product in range(3):
        p.locator(".m-toolbar select").first.select_option(index=product)
        for concept in range(3):
            p.locator(".m-toolbar select").last.select_option(index=concept)
            assert p.locator(".m-print").count() == 3
            for fmt in ("Feed", "Carrossel", "Capa de reel", "Banner", "Story"):
                button(p, fmt).click()
                if fmt in ("Carrossel", "Story"):
                    button(p, "Quadro 2").click()
                    verify(p)
                    button(p, "Quadro 3").click()
                verify(p)
                if product == 0 and concept == 0 and fmt != "Feed" and width in (390, 1440):
                    p.locator(".m-print").first.evaluate("e=>e.scrollIntoView({block:'center'})")
                    verify(p, "formato-"+fmt.replace(" ","-"))
                if fmt == "Feed" and width in (390, 1440):
                    for k in range(3 if width == 390 else 1):
                        card = p.locator(".m-print").nth(k)
                        card.evaluate("e=>e.scrollIntoView({block:'center'})")
                        verify(p, f"arte-{product+1}-{concept+1}-{k+1}")
    button(p, "Ver roteiro").press("Enter")
    assert p.locator(".m-frame").count() == 4
    verify(p, "roteiro")
    p.locator(".m-frame").first.evaluate("e=>e.scrollIntoView({block:'center'})")
    verify(p, "quadros")
    tab(p, 1)
    verify(p, "estrategia")
    assert p.locator(".m-channel").count() == 8
    tab(p, 2)
    verify(p, "calendario")
    p.get_by_text("30 de 90", exact=False).wait_for()
    button(p, "Próxima").click()
    assert "Dia 10" in p.locator(".m-days article").first.inner_text()
    p.get_by_label("Canal", exact=True).select_option(label="Google")
    p.get_by_label("Formato", exact=True).select_option(label="Reels")
    p.get_by_text("Nenhum rascunho", exact=False).wait_for()
    button(p, "Limpar filtros").click()
    p.get_by_text("90 de 90", exact=False).wait_for()
    p.get_by_label("Marca", exact=True).select_option(label="Pompilu")
    p.get_by_label("Produto", exact=True).select_option(index=2)
    p.get_by_label("Objetivo", exact=True).select_option(label="Descoberta")
    button(p, "Arte").click()
    assert "M8-C-" in p.locator(".m-brief").inner_text()
    tab(p, 4)
    verify(p, "teste-ab")
    assert p.locator(".m-ab .m-print").count() == 2
    assert len(set(p.locator(".m-ab .m-line strong").evaluate_all("els=>els.map(e=>getComputedStyle(e).fontSize)")))==1
    tab(p, 5)
    verify(p, "simulador")
    for i in range(5):
        p.locator(".m-options button").nth(i).click()
    for i in range(3):
        p.locator(".m-scenario").nth(i).click()
        p.get_by_label("CTR (%)").fill("")
        p.get_by_role("alert").wait_for()
        p.get_by_label("CTR (%)").fill("0")
        assert "N/D" in p.locator(".m-stats").first.inner_text()
        button(p, "Restaurar cenário").click()
    p.locator(".m-stats").first.evaluate("e=>e.scrollIntoView({block:'start'})")
    verify(p, "metricas")
    tab(p, 6)
    verify(p, "revisao")
    assert button(p, "Registrar decisão").is_disabled()
    assert button(p, "Registrar análise local").is_disabled()
    button(p, "Registrar decisão").evaluate("e=>e.scrollIntoView({block:'center'})")
    verify(p, "controles")
    button(p, "Registrar análise local").evaluate("e=>e.scrollIntoView({block:'center'})")
    verify(p, "agentes")
    p.locator("summary").first.click()
    verify(p)
    assert not errors, errors
    print("PASS", width, "offline")
    p.close()


def integrated(browser):
    p = browser.new_page(viewport={"width": 390, "height": 844}, service_workers="block")
    p.set_default_timeout(5000)
    state = "anonymous"
    requests, errors, history = [], [], []
    p.on("pageerror", lambda _: errors.append("page error"))

    def route(r):
        path = r.request.url.removeprefix(BASE).split("?")[0]
        if not r.request.url.startswith(BASE):
            errors.append("external")
            return r.abort()
        if path == "api/marketing" and state == "owner" and r.request.method == "POST":
            body = r.request.post_data_json
            requests.append(body["op"])
            if body["op"] == "decide":
                history.append(dict(body, seq=1, reviewer="Titular 01", at=1))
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
        if path == "api/marketing":
            if state == "error":
                return r.fulfill(status=500, json={})
            return r.fulfill(json={"revision": "008A.1", "authorized": state == "owner",
                                   "history": history, "analyzed": bool(requests),
                                   "states": {}, "admin": True})
        file = (Path("dist") / (path or "index.html")).resolve()
        if file.is_relative_to(Path("dist").resolve()) and file.is_file():
            return r.fulfill(path=file)
        errors.append("unexpected path")
        return r.abort()

    p.route("**/*", route)
    p.goto(BASE + "#marketing")
    p.locator(".login input").first.wait_for()
    assert not p.locator(".mk").count()
    state = "viewer"
    p.goto(BASE)
    p.reload()
    p.get_by_text("Estúdio de marketing").click()
    p.locator(".m-posters").wait_for()
    verify(p)
    tab(p, 6)
    p.get_by_text("Somente leitura de decisões", exact=False).wait_for()
    assert button(p, "Registrar decisão").is_disabled()
    state = "error"
    button(p, "Atualizar histórico").click()
    p.get_by_role("alert").wait_for()
    assert button(p, "Registrar análise local").is_disabled()
    state = "owner"
    button(p, "Atualizar histórico").click()
    button(p, "Registrar análise local").click()
    p.get_by_text("Titular 01 identificado.", exact=True).wait_for()
    for label in ["Decisão", "Motivo", "Comentário controlado"]:
        p.get_by_label(label, exact=True).select_option(index=3)
    button(p, "Registrar decisão").click()
    p.get_by_text("Versão encerrada.", exact=True).wait_for()
    assert button(p, "Registrar decisão").is_disabled()
    assert requests == ["analyze", "decide"] and not errors, errors
    verify(p)
    p.locator("a[href='#painel']").click()
    p.locator(".review-shell").wait_for()
    print("PASS integrated mocks")
    p.close()


with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    print("Chromium", browser.version)
    for w, h in [(390, 844), (768, 1024), (1024, 820), (1440, 960)]:
        offline(browser, w, h)
    integrated(browser)
    browser.close()

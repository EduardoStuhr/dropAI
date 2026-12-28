"""Offline visual checks. Use only a generated HTML and a local build with synthetic API."""
import os
import json
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

FILE = Path(sys.argv[1]).resolve().as_uri()
BASE = "http://localhost:8299/"
DIR = os.getenv("PREVIEW_DIR")
if DIR:
    Path(DIR).mkdir(parents=True, exist_ok=True)


def button(p, label):
    return p.get_by_role("button", name=label, exact=True)


def verify(p, name=None):
    p.evaluate("document.fonts.ready")
    width = p.viewport_size["width"]
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, name)
    assert not p.locator("form,iframe,video,audio,textarea,a:not([href^='#'])").count()
    assert p.locator(".d-seal").evaluate("e=>e.getBoundingClientRect().bottom===innerHeight")
    if name and DIR and width in (390, 1440):
        p.screenshot(path=Path(DIR) / f"DEMO-{width}-{name}.png")


def offline(b, w, h):
    p = b.new_page(viewport={"width": w, "height": h}, reduced_motion="reduce", service_workers="block")
    errors = []
    p.on("pageerror", lambda _: errors.append("page error"))

    def route(r):
        if r.request.url == FILE:
            return r.continue_()
        errors.append("external")
        return r.abort()

    def tab(i):
        p.locator(".ds nav button").nth(i).click()
        p.locator(".ds nav").evaluate("e=>e.scrollIntoView({block:'start'})")

    def select(label, value):
        p.get_by_label(label, exact=True).select_option(value)

    def click(label):
        button(p, label).click()

    p.route("**/*", route)
    p.goto(FILE)
    p.set_default_timeout(4000)
    assert p.locator('meta[http-equiv="Content-Security-Policy"]').count()
    verify(p)
    p.keyboard.press("Tab")
    assert p.locator(".ds :focus-visible").evaluate("e=>getComputedStyle(e).outlineStyle!='none'")
    click("Iniciar")
    click("Pausar")
    assert not button(p, "Avançar").count()
    click("Retomar")
    for i in range(10):
        click("Avançar")
        if i == 6:
            p.evaluate("scrollTo(0,0)")
            verify(p, "01-painel")
    for i, name in enumerate(["fluxo", "operacao", "financeiro", "agentes", "auditoria"]):
        tab(i)
        verify(p, f"0{i+2}-{name}")
        if i == 2:
            select("Categoria das linhas", "purchase")
            select("Dia lógico", "1")
            verify(p)
        if i == 3:
            assert p.locator(".d-roster button").count() == 10
            p.locator(".d-roster button").filter(has_text="IRIS").click()
            verify(p)
        if i == 4:
            p.locator(".d-view summary").first.click()
            verify(p)
    with p.expect_download() as dl:
        click("Relatório DEMO")
    report = json.loads(Path(dl.value.path()).read_text())
    assert report["complete"] and report["summary"]["cash"] == 1930
    assert len(report["events"]) == 12 and report["scenario"] == "DEMO-OK"
    click("Reiniciar")
    assert button(p, "Avançar").count()
    select("Histórico da execução", "DEMO-RUN-001")
    assert button(p, "Ver auditoria").count()
    for scenario in ["DISPUTE", "DLQ", "RACE", "ZERO"]:
        select("Cenário para nova execução", "DEMO-"+scenario)
        click("Iniciar")
        for _ in range(18):
            if button(p, "Ver auditoria").count():
                break
            if button(p, "Reservar B").count():
                click("Reservar B")
            elif button(p, "Decisão DEMO").count():
                click("Decisão DEMO")
            else:
                click("Avançar")
        assert button(p, "Ver auditoria").count()
        if scenario == "DISPUTE":
            tab(4)
            select("Resultado do evento", "Rejeitado")
            p.locator(".d-view summary").first.click()
            verify(p, "07-rejeicao")
        if scenario == "DLQ":
            tab(4)
            verify(p, "08-falha")
        if scenario == "RACE":
            tab(1)
            select("Pedido", "DEMO-PED-B")
            verify(p, "09-reserva")
        if scenario == "ZERO":
            for i in range(5):
                tab(i)
                verify(p)
    select("Projeto", "DEMO-ENSAIO")
    assert p.get_by_label("Histórico da execução").locator("option").count() == 1
    assert not errors, errors
    print("PASS", w, "offline")
    p.close()


def integrated(b):
    p = b.new_page(viewport={"width": 390, "height": 844}, service_workers="block")
    p.set_default_timeout(5000)
    state = "anonymous"
    writes, errors = [], []
    p.on("pageerror", lambda _: errors.append("page error"))
    mock = json.loads(subprocess.check_output(["node", "--experimental-strip-types", "--input-type=module", "-e",
        """import {init,options,advance} from './src/sim/engine.ts'
        let s=init('DEMO-LAB','DEMO-RUN-001','DEMO-REPLACE')
        while(options(s)[0].packet.kind!=='replace')s=advance(s,options(s)[0])
        console.log(JSON.stringify(s))"""]))

    def route(r):
        path = r.request.url.removeprefix(BASE).split("?")[0]
        if not r.request.url.startswith(BASE):
            errors.append("external")
            return r.abort()
        if path == "api/sim" and state == "admin" and r.request.method == "POST":
            writes.append(r.request.post_data_json["op"])
            return r.fulfill(json={"state": mock})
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
        if path == "api/sim":
            if state == "error":
                return r.fulfill(status=500, json={})
            return r.fulfill(json={"authorized": False, "rejected": [], "runs": [mock] if writes else [],
                                   "state": mock if writes else None, "admin": state == "admin"})
        file = (Path("dist") / (path or "index.html")).resolve()
        if file.is_relative_to(Path("dist").resolve()) and file.is_file():
            return r.fulfill(path=file)
        errors.append("unexpected path "+path)
        return r.abort()

    p.route("**/*", route)
    p.goto(BASE + "#simulacao")
    p.locator(".login input").first.wait_for()
    assert not p.locator(".ds").count()
    state = "viewer"
    p.goto(BASE)
    p.reload()
    p.get_by_text("Central de simulação", exact=True).click()
    p.get_by_text("Somente leitura", exact=False).wait_for()
    assert button(p, "Iniciar").is_disabled()
    state = "error"
    button(p, "Atualizar histórico").click()
    p.get_by_role("alert").wait_for()
    assert button(p, "Iniciar").is_disabled()
    state = "admin"
    button(p, "Atualizar histórico").click()
    p.get_by_label("Cenário para nova execução").select_option("DEMO-REPLACE")
    button(p, "Iniciar").click()
    button(p, "Decisão DEMO").wait_for()
    assert button(p, "Decisão DEMO").is_disabled()
    verify(p)
    assert writes == ["start"] and not errors, errors
    print("PASS integrated mocks")
    p.close()


with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
    print("Chromium", browser.version)
    for w, h in [(390, 844), (768, 1024), (1024, 820), (1440, 960)]:
        offline(browser, w, h)
    integrated(browser)
    browser.close()

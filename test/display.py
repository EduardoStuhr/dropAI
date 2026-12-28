"""Optional smoke test. Serve the build from memory and refuse external requests."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8299/"
STUDY = json.loads(subprocess.check_output([
    "node", "--experimental-strip-types", "-e",
    "import {study} from './test/fixtures.ts'; console.log(JSON.stringify(study))"
]))


def exercise(browser, width, synthetic):
    page = browser.new_page(viewport={"width": width, "height": 920},
                            service_workers="block")
    errors = []
    page.on("pageerror", lambda _: errors.append("page error"))

    def route(req):
        url = req.request.url
        if not url.startswith(BASE) or req.request.method != "GET":
            errors.append("unexpected request")
            return req.abort()
        path = url.removeprefix(BASE).split("?")[0]
        if path == "api/state":
            return req.fulfill(json={"role": "Admin", "control": {"paused": False, "level": 1},
                                     "logs": [], "approvals": [], "usage": {}})
        if path == "api/data":
            return req.fulfill(json=STUDY if synthetic else {"Piloto": [], "Hipóteses": []})
        if path == "api/review":
            return req.fulfill(json={"day": "2026-12-28", "revision": "006A.1", "seq": {},
                                     "history": [], "reasons": [], "authorized": False})
        asset = (Path("dist") / (path or "index.html")).resolve()
        if asset.is_relative_to(Path("dist").resolve()) and asset.is_file():
            return req.fulfill(path=asset)
        return req.abort()

    page.route("**/*", route)
    page.set_default_timeout(5000)
    page.goto(BASE)
    app = page.locator(".commercial")

    def click(name):
        app.get_by_role("button", name=name, exact=True).click()

    if synthetic:
        page.get_by_role("button", name="Validação comercial • 006A").click()
    app.locator(".choice").first.wait_for()
    assert app.locator(".choice").count() >= 3
    page.get_by_text("Inserir referências em lote").click()
    page.get_by_placeholder("Cole a linha do relatório privado").fill("mala|11|10,25;cabos|22|20,55")
    assert page.get_by_label("Preço-alvo histórico (R$)").input_value() == "10,25"
    click("Remover referências")
    page.get_by_text("Inserir referências em lote").click()
    click("Evidências")
    app.get_by_text("K1", exact=False).first.wait_for()
    app.locator(".choice").nth(1).click()
    click("Fornecimento")
    app.get_by_text("CJGJ1734054-Gray", exact=False).first.wait_for()
    click("Simulador")
    click("Carregar exemplo sintético")
    app.get_by_text("Líquido estimado / mês", exact=True).wait_for()
    app.get_by_label("Preço bruto (R$)").fill("")
    app.get_by_text("Cálculo bloqueado", exact=False).wait_for()
    for name in ["Riscos", "Revisão", "Relatório", "Radar"]:
        click(name)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if name == "Revisão":
            assert app.get_by_role("button", name="Registrar decisão").is_disabled()
    assert not errors
    if os.environ.get("PREVIEW_DIR") and not synthetic:
        page.screenshot(path=Path(os.environ["PREVIEW_DIR"]) / f"dropAI-006A-{width}.png", full_page=True)
    print("PASS", width, "synthetic" if synthetic else "clean")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
        for size in (390, 1440):
            for fixture in (False, True):
                exercise(browser, size, fixture)
        browser.close()

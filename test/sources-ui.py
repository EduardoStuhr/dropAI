"""Built app, isolated local API and intercepted public data, without a network listener."""
from pathlib import Path
from subprocess import Popen, PIPE
from urllib.parse import urlsplit
import os
import json
from playwright.sync_api import sync_playwright, expect

BASE = "http://localhost:8299/"


def exercise(browser, width):
    node = Popen(["node", "--experimental-strip-types", "test/sources-ui.mjs"],
                 stdin=PIPE, stdout=PIPE, text=True)
    p = browser.new_page(viewport={"width": width, "height": 932},
                         service_workers="block", reduced_motion="reduce")
    errors, actions = [], []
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
            if path == "/api/sources":
                body = r.request.post_data_json
                if body:
                    actions.append(body["op"])
                print(json.dumps(body), file=node.stdin, flush=True)
                v = json.loads(node.stdout.readline())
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
        expect(p.get_by_text("Registro de fontes")).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")

    try:
        p.route("**/*", route)
        p.goto(BASE)
        expect(p.locator("article h1")).to_be_visible()
        nav("Radar de produtos")
        expect(p.get_by_text("Sem fonte registrada")).to_be_visible()
        button("Registrar candidato").press("Enter")
        button("Revisar e aceitar").click()
        expect(p.get_by_text("Revisada", exact=True)).to_be_visible()
        nav("Inteligência de mercado")
        expect(p.get_by_label("Preço unitário (R$)")).to_have_value("")
        button("Consultar BCB").click()
        expect(p.get_by_text("Em revisão", exact=True)).to_be_visible()
        button("Revisar e aceitar").click()
        expect(p.get_by_text("Revisada", exact=True)).to_be_visible()
        expect(p.get_by_text("R$ 5,1234 por US$ 1")).to_be_visible()
        button("Revogar").click()
        expect(p.get_by_text("Revogada", exact=True)).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        nav("Fornecedores")
        expect(button("Vincular cache C4")).to_be_disabled()
        expect(button("Consultar estoque · 10 pts")).to_be_disabled()
        expect(button("Estimar frete · 10 pts")).to_be_disabled()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert actions == ["collect", "review", "collect", "review", "review"]
        assert not errors, errors
        print("PASS", width, "candidato, BCB interceptado, revisão, revogação, C4 ausente, gates, zero rede")
    finally:
        p.close()
        node.stdin.close()
        node.wait(timeout=4)


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    print("Chromium", browser.version)
    for size in (390, 1440):
        exercise(browser, size)
    browser.close()

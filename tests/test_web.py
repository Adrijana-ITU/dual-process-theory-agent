import importlib.util
import re

import pytest
from fastapi.testclient import TestClient

from dpt_tutor import config
from dpt_tutor.agents import diagnostic as da, feedback as fc, misconception as ma
from dpt_tutor.orchestrator import Orchestrator
from dpt_tutor.store import Store

from test_feedback import turn
from test_orchestrator import da_reply, ma_reply


@pytest.fixture
def web(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("web_app", config.ROOT / "web" / "app.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.orch = Orchestrator(Store(tmp_path / "web.db"))
    monkeypatch.setattr(config, "EDUCATOR_PASSWORD", "pw")
    return mod, TestClient(mod.app)


def test_decline_consent_stores_nothing(web):
    mod, c = web
    r = c.post("/consent", data={"choice": "decline"})
    assert "chose not to take part" in r.text
    assert c.get("/login").url.path == "/"          # no consent -> back to consent page
    assert mod.orch.store.sessions() == []


def test_full_student_flow_and_educator_page(web, fake_llm):
    mod, c = web
    fake_llm(da, da_reply("NEEDS SUPPORT", 4), da_reply("NEEDS SUPPORT", 2), da_reply("CORRECT", 2, True))
    fake_llm(ma, ma_reply("C1"))
    fake_llm(fc, turn("Task B: which formula?"), turn("Check the units of $h/\\lambda$.", task="C"))

    assert "Informed consent" in c.get("/").text
    c.post("/consent", data={"choice": "agree"})
    r = c.post("/login", data={"code": "P01"})
    assert "Screening question" in r.text
    r = c.post("/sq", data={"answer": "light comes out"})
    assert "Explanation" in r.text
    assert "Your answer is not complete, here is the full explanation." in r.text
    assert "Go to the next question" in r.text
    r = c.get("/q")
    assert "Target question" in r.text and 'action="/tq1"' in r.text
    r = c.post("/tq1", data={"option": "11", "reasoning": "11 lines"})
    assert "Task B: which formula?" in r.text and "Resubmit" in r.text
    j = c.post("/api/chat", json={"text": "E = h/lambda"}).json()
    assert [m["role"] for m in j["dialogue"]] == ["tutor", "student", "tutor"] and j["status"] == "in progress"
    assert j["task"] == "C"
    r = c.get("/q")
    assert 'id="energy-level-diagram"' in r.text and "/static/energy-levels.svg" in r.text
    assert 'data-task="C"' in r.text
    diagram_tag = re.search(r'<figure id="energy-level-diagram"[^>]*>', r.text)
    assert diagram_tag and "hidden" not in diagram_tag.group(0)
    assert c.get("/static/energy-levels.svg").status_code == 200
    r = c.post("/tq1/resubmit", data={"option": "6", "reasoning": "pairs of levels"})
    assert "You have finished" in r.text

    # logging in again with the same code continues the same session
    c2 = TestClient(mod.app)
    c2.post("/consent", data={"choice": "agree"})
    assert "You have finished" in c2.post("/login", data={"code": "P01"}).text

    # educator
    assert "Password" in c.get("/educator").text
    assert "Wrong password" in c.post("/educator/login", data={"password": "x"}).text
    r = c.post("/educator/login", data={"password": "pw"})
    assert "Class overview" in r.text and "P01" in r.text and "C1" in r.text
    sid = mod.orch.store.sessions()[0]["session_id"]
    r = c.get(f"/educator/s/{sid}")
    assert "Tutor dialogue" in r.text and "Answer changed: yes" in r.text
    csv = c.get("/educator/export.csv")
    assert csv.headers["content-type"].startswith("text/csv") and "P01" in csv.text


def test_educator_page_off_without_password(web, monkeypatch):
    mod, c = web
    monkeypatch.setattr(config, "EDUCATOR_PASSWORD", "")
    assert "turned off" in c.get("/educator").text
    assert c.get("/educator/export.csv").url.path == "/educator"


def test_copy_paste_protection_is_configurable(web, monkeypatch):
    _, c = web
    c.post("/consent", data={"choice": "agree"})
    c.post("/login", data={"code": "P02"})

    monkeypatch.setattr(config, "DISABLE_COPY_PASTE", True)
    enabled = c.get("/q").text
    assert 'class="copy-paste-disabled"' in enabled
    assert "/static/clipboard-guard.js" in enabled
    assert 'id="answer"' in enabled and "data-no-paste" in enabled
    assert 'id="clipboard-notice"' in enabled
    assert "Copying and pasting are disabled." in enabled

    monkeypatch.setattr(config, "DISABLE_COPY_PASTE", False)
    disabled = c.get("/q").text
    assert 'class="copy-paste-disabled"' not in disabled
    assert "/static/clipboard-guard.js" not in disabled
    assert 'id="clipboard-notice"' not in disabled

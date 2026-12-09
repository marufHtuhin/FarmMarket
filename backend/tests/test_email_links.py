"""End-to-end email tests: the forgot-password OTP code in the sent email,
and the registration verification link (the only link email left).

No real email is ever sent: smtplib.SMTP is mocked and the sent message
is captured. BackgroundTasks runs synchronously under TestClient, so the
mock is invoked before the test client returns.

Forgot-password no longer sends a link (1 Dec 2026): it emails a 6-digit
code, verified at /auth/verify-reset-otp. The verification link still
exists and must start with the Origin the request actually came from.
"""
import re
import smtplib
from unittest.mock import MagicMock

import pytest

from conftest import register
from app.services import mailer

SMTP_ENV = {"SMTP_HOST": "smtp.example.com", "SMTP_USER": "user@example.com",
            "SMTP_PASSWORD": "pw"}

_CODE_RE = re.compile(r"^\d{6}$")


@pytest.fixture()
def smtp_capture(monkeypatch):
    """Mock smtplib.SMTP; yields the list of sent EmailMessage objects."""
    sent = []
    server = MagicMock()
    server.send_message.side_effect = lambda msg: sent.append(msg)
    cls = MagicMock(return_value=server)
    server.__enter__.return_value = server
    monkeypatch.setattr(smtplib, "SMTP", cls)
    return sent


def _set_smtp(monkeypatch):
    for key, value in SMTP_ENV.items():
        monkeypatch.setenv(key, value)


def _otp_code(messages):
    """The 6-digit reset code from the captured reset email."""
    for msg in messages:
        body = msg.get_body(preferencelist=("plain",)).get_content()
        for line in body.splitlines():
            if _CODE_RE.match(line.strip()):
                return line.strip()
    raise AssertionError("no 6-digit reset code in any captured email")


def _verify_link(messages):
    """The verification link from the captured verification email."""
    for msg in messages:
        body = msg.get_body(preferencelist=("plain",)).get_content()
        for line in body.splitlines():
            line = line.strip()
            if "/verify-email?token=" in line:
                return line
    raise AssertionError("no verify-email link in any captured email")


def test_forgot_password_sends_otp_code_email(client, smtp_capture, monkeypatch):
    """The reset email carries a 6-digit code and NO reset link any more."""
    _set_smtp(monkeypatch)
    register(client, "f@x.t", "farmer")
    r = client.post("/api/v1/auth/forgot-password", json={"email": "f@x.t"})
    assert r.status_code == 200
    code = _otp_code(smtp_capture)
    assert len(code) == 6 and code.isdigit()
    for msg in smtp_capture:
        body = msg.get_body(preferencelist=("plain",)).get_content()
        assert "/reset-password?token=" not in body


def test_forgot_password_otp_code_verifies_and_resets(client, smtp_capture, monkeypatch):
    """End to end through the inbox: the emailed code verifies and the
    issued token resets the password."""
    _set_smtp(monkeypatch)
    register(client, "f@x.t", "farmer")
    assert client.post("/api/v1/auth/forgot-password",
                       json={"email": "f@x.t"}).status_code == 200
    code = _otp_code(smtp_capture)
    v = client.post("/api/v1/auth/verify-reset-otp",
                    json={"email": "f@x.t", "otp": code})
    assert v.status_code == 200, v.text
    token = v.json()["reset_token"]
    assert client.post("/api/v1/auth/reset-password",
                       json={"token": token,
                             "new_password": "NewPass1!"}).status_code == 200
    assert client.post("/api/v1/auth/login",
                       json={"email": "f@x.t",
                             "password": "NewPass1!"}).status_code == 200


def test_verification_link_uses_origin(monkeypatch, client, smtp_capture):
    """Local dev case: FRONTEND_ORIGINS still starts with the stale :5500
    Live Server entry, but the request came from the vite frontend on
    :5173 — the emailed verification link must point at :5173, not :5500."""
    _set_smtp(monkeypatch)
    monkeypatch.delenv("PUBLIC_BASE_URL", raising=False)
    monkeypatch.setenv("FRONTEND_ORIGINS",
                       "http://127.0.0.1:5500,http://localhost:5500,"
                       "http://127.0.0.1:5173,http://localhost:5173")
    r = client.post("/api/v1/auth/register",
                    json={"name": "User f", "email": "f@x.t",
                          "password": "Passw0rd!", "role": "farmer",
                          "district": "Gazipur"},
                    headers={"Origin": "http://127.0.0.1:5173"})
    assert r.status_code == 200, r.text
    link = _verify_link(smtp_capture)
    assert link.startswith("http://127.0.0.1:5173/verify-email?token=")
    assert ":5500" not in link


def test_verification_link_public_base_url_wins_over_origin(monkeypatch, client, smtp_capture):
    _set_smtp(monkeypatch)
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://app.example.com")
    r = client.post("/api/v1/auth/register",
                    json={"name": "User f", "email": "f@x.t",
                          "password": "Passw0rd!", "role": "farmer",
                          "district": "Gazipur"},
                    headers={"Origin": "http://127.0.0.1:5173"})
    assert r.status_code == 200, r.text
    assert _verify_link(smtp_capture).startswith(
        "https://app.example.com/verify-email?token=")

"""Authenticated regression checks for the shared MarketOps asset-context drawers."""

from __future__ import annotations

import os
import re

import pytest
from playwright.sync_api import Browser, Page, expect


@pytest.fixture(scope="session")
def config() -> tuple[str, str, str]:
    username = (os.getenv("SIGNALOPS_E2E_ADMIN_USERNAME") or os.getenv("SIGNALOPS_WEB") or "").strip()
    password = (os.getenv("SIGNALOPS_E2E_ADMIN_PASSWORD") or os.getenv("SIGNALOPS_WEB_PASS") or "").strip()
    base_url = os.getenv("SIGNALOPS_E2E_BASE_URL", "https://signalops.syncratic.io").rstrip("/")
    if not username or not password:
        pytest.skip("vertical drawer UI smoke is not configured")
    return base_url, username, password


def login(page: Page, config: tuple[str, str, str]) -> None:
    base_url, username, password = config
    page.goto(f"{base_url}/marketops/review", wait_until="domcontentloaded")
    if page.get_by_role("heading", name="Review Queue").is_visible(timeout=5_000):
        return
    page.get_by_role("button", name="Sign in").click()
    page.locator("#username, input[name='username']").or_(page.get_by_role("textbox", name="Email or username")).first.fill(username)
    page.locator("#password, input[name='password']").or_(page.get_by_role("textbox", name="Password")).first.fill(password)
    page.locator("#kc-login, input[type='submit']").or_(page.get_by_role("button", name="Continue")).first.click()
    page.wait_for_url(re.compile(re.escape(base_url) + r"/marketops/review"), timeout=30_000)


def test_review_queue_drawer_has_asset_context_header(browser: Browser, config: tuple[str, str, str]) -> None:
    page = browser.new_page()
    try:
        login(page, config)
        expect(page.get_by_role("heading", name="Review Queue")).to_be_visible(timeout=30_000)
        row = page.locator("tbody tr").first
        if not row.is_visible(timeout=30_000):
            pytest.skip("Review Queue has no material rows in the current tenant")
        row.click()
        drawer = page.get_by_role("dialog", name=re.compile("Review Queue detail"))
        expect(drawer).to_be_visible(timeout=30_000)
        expect(drawer).to_contain_text("Asset context")
        expect(drawer).to_contain_text(re.compile(r"Global EOD|Asset preview"))
        expect(drawer.get_by_role("button", name="Close Review Queue detail")).to_be_visible()
        drawer.get_by_role("button", name="Close Review Queue detail").click()
        expect(drawer).to_be_hidden(timeout=5_000)
    finally:
        page.context.close()


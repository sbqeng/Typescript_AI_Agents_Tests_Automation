from typing import Iterator
import pytest
from playwright.sync_api import APIRequestContext, Page, Playwright
from src.api.endpoints import BASE_URL as BACKTRACE_BASE_URL
from src.data.users import STANDARD_USER
from src.pages.inventory_page import InventoryPage
from src.pages.login_page import LoginPage


@pytest.fixture
def login_page(page: Page) -> LoginPage:
    login = LoginPage(page)
    login.open()
    return login


@pytest.fixture
def logged_in_inventory_page(login_page: LoginPage) -> InventoryPage:
    login_page.login(STANDARD_USER.username, STANDARD_USER.password)
    return InventoryPage(login_page.page)


@pytest.fixture
def backtrace_api_context(playwright: Playwright) -> Iterator[APIRequestContext]:
    context = playwright.request.new_context(base_url=BACKTRACE_BASE_URL)
    yield context
    context.dispose()

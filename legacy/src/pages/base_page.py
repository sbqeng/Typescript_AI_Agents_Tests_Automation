import json
import re
from pathlib import Path

from playwright.sync_api import Locator, Page

BASE_URL = "https://www.saucedemo.com"
LOCATORS_DIR = Path(__file__).resolve().parent.parent / "locators"


def _to_snake_case(class_name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", class_name).lower()


class BasePage:
    def __init__(self, page: Page) -> None:
        self.page = page
        self._locators = self._load_locators()

    def _load_locators(self) -> dict[str, str]:
        path = LOCATORS_DIR / f"{_to_snake_case(type(self).__name__)}.json"
        return json.loads(path.read_text())

    def goto(self, path: str = "/") -> None:
        """Navigate to a path relative to the SauceDemo base URL."""
        self.page.goto(f"{BASE_URL}{path}")

    def locator(self, key: str, **placeholders: str) -> Locator:
        """Resolve a named locator from this page's JSON file, by its `data-test` value.

        `data-test` is SauceDemo's own attribute (not Playwright's default `data-testid`).
        Pass placeholders for templated entries, e.g. locator("add_to_cart_button", slug=...).
        """
        value = self._locators[key].format(**placeholders)
        return self.page.locator(f'[data-test="{value}"]')

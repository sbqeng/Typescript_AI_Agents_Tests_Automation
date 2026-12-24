import allure
import pytest
from src.pages.base_page import BasePage


class _FakePage:
    """Stands in for a Playwright Page: returns the selector string it was handed, unexecuted."""

    def locator(self, selector: str) -> str:
        return selector


class _StubPage(BasePage):
    """A BasePage with controlled locators, isolating resolution logic from any JSON file on disk."""

    def _load_locators(self) -> dict[str, str]:
        return {
            "login_button": "login-button",
            "add_to_cart_button": "add-to-cart-{slug}",
            "blank": "",
        }


@pytest.fixture
def stub_page() -> _StubPage:
    return _StubPage(_FakePage())


@pytest.mark.unit
class TestLocatorResolution:
    """`BasePage.locator` maps a JSON key (optionally templated) to a `[data-test="..."]` selector."""

    @pytest.mark.parametrize(
        "key, kwargs, expected_selector",
        [
            ("login_button", {}, '[data-test="login-button"]'),
            (
                "add_to_cart_button",
                {"slug": "sauce-labs-backpack"},
                '[data-test="add-to-cart-sauce-labs-backpack"]',
            ),
            (
                "add_to_cart_button",
                {"slug": "test.allthethings()-t-shirt-(red)"},  # edge: real slug with dots/parens
                '[data-test="add-to-cart-test.allthethings()-t-shirt-(red)"]',
            ),
            ("blank", {}, '[data-test=""]'),  # edge: empty locator value
        ],
    )
    def test_builds_expected_selector(
        self, stub_page: _StubPage, key: str, kwargs: dict, expected_selector: str
    ) -> None:
        """Static keys resolve verbatim; templated keys substitute their placeholder before building."""
        with allure.step(f"1. Resolve locator '{key}' with {kwargs}"):
            selector = stub_page.locator(key, **kwargs)
        with allure.step(f"2. Expect selector {expected_selector}"):
            assert selector == expected_selector

    @pytest.mark.parametrize(
        "key, kwargs",
        [
            ("does_not_exist", {}),  # unknown key
            ("add_to_cart_button", {}),  # templated, but the required {slug} wasn't supplied
            ("add_to_cart_button", {"wrong": "x"}),  # templated, wrong placeholder name
        ],
    )
    def test_raises_rather_than_returning_a_broken_selector(
        self, stub_page: _StubPage, key: str, kwargs: dict
    ) -> None:
        """Negative: an unknown or under-specified key must fail loudly at the call site.

        A templated value called without its placeholder must raise here, not silently
        produce '[data-test="add-to-cart-{slug}"]' that matches nothing in the DOM later.
        """
        with allure.step(f"1. Resolve '{key}' with {kwargs} and expect KeyError"):
            with pytest.raises(KeyError):
                stub_page.locator(key, **kwargs)

import allure
import pytest
from playwright.sync_api import Error as PlaywrightError

from src.pages.inventory_page import InventoryPage
from src.utils.price_utils import parse_price


@pytest.mark.e2e
class TestInventorySorting:
    """The sort dropdown reorders products by name or price, ascending or descending."""

    @pytest.mark.parametrize(
        "option, dimension, reverse",
        [
            pytest.param("az", "name", False, id="name_a_to_z"),
            pytest.param("za", "name", True, id="name_z_to_a"),
            pytest.param("lohi", "price", False, id="price_low_to_high"),
            pytest.param("hilo", "price", True, id="price_high_to_low"),
        ],
    )
    def test_sorting_orders_products(
        self, logged_in_inventory_page: InventoryPage, option: str, dimension: str, reverse: bool
    ) -> None:
        """Each sort option yields a list that matches Python's own sort of the same values."""
        page = logged_in_inventory_page
        with allure.step(f"1. Select sort order '{option}'"):
            page.sort_by(option)
        with allure.step(f"2. Read the displayed {dimension}s"):
            if dimension == "name":
                values = page.item_names.all_inner_texts()
            else:
                values = [parse_price(p) for p in page.item_prices.all_inner_texts()]
        with allure.step(f"3. Assert the {dimension}s are sorted (reverse={reverse})"):
            assert values == sorted(values, reverse=reverse)

    @pytest.mark.parametrize(
        "facet, expected",
        [
            pytest.param("selected_value", "az", id="dropdown_defaults_to_az"),
            pytest.param("first_product", "Sauce Labs Backpack", id="first_product_is_backpack"),
        ],
    )
    def test_default_sort_state(
        self, logged_in_inventory_page: InventoryPage, facet: str, expected: str
    ) -> None:
        """Edge: with no interaction, the page loads sorted Name (A to Z) by default."""
        page = logged_in_inventory_page
        with allure.step(f"1. Read the default {facet}"):
            actual = (
                page.sort_dropdown.input_value()
                if facet == "selected_value"
                else page.item_names.first.inner_text()
            )
        with allure.step(f"2. Assert it equals {expected!r}"):
            assert actual == expected

    @pytest.mark.parametrize("bogus_option", ["price-descending", "ZA"])
    def test_unknown_sort_option_is_rejected(
        self, logged_in_inventory_page: InventoryPage, bogus_option: str
    ) -> None:
        """Negative: selecting an option the dropdown doesn't offer raises rather than silently no-ops."""
        with allure.step(f"1. Attempt to select the unknown option {bogus_option!r}"):
            with pytest.raises(PlaywrightError):
                logged_in_inventory_page.sort_by(bogus_option, timeout=2000)

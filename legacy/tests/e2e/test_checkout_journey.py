import allure
import pytest
from playwright.sync_api import expect
from src.data.checkout_factory import random_checkout_info
from src.pages.inventory_page import InventoryPage
from src.utils.price_utils import calculate_tax, calculate_total, parse_price

BACKPACK = "sauce-labs-backpack"
BIKE_LIGHT = "sauce-labs-bike-light"
ONESIE = "sauce-labs-onesie"


@pytest.mark.e2e
class TestCheckoutJourney:
    """Full login→cart→checkout→confirmation journeys, verifying the money math on the way."""

    @pytest.mark.parametrize(
        "slugs",
        [
            pytest.param([BACKPACK], id="single_item"),  # edge: one line item
            pytest.param([BACKPACK, BIKE_LIGHT], id="two_items"),
            pytest.param([BACKPACK, BIKE_LIGHT, ONESIE], id="three_items"),
        ],
    )
    def test_full_purchase_journey(
        self, logged_in_inventory_page: InventoryPage, slugs: list[str]
    ) -> None:
        """For any cart, the overview's subtotal/tax/total agree with our own calculation,
        and finishing the order reaches the 'Thank you for your order!' confirmation."""
        page = logged_in_inventory_page
        with allure.step(f"1. Add {len(slugs)} product(s) to the cart"):
            for slug in slugs:
                page.add_to_cart(slug)

        with allure.step("2. Proceed from cart to the checkout information step"):
            info_page = page.go_to_cart().go_to_checkout()

        with allure.step("3. Fill the checkout form with random valid details"):
            info = random_checkout_info()
            info_page.fill_info(info.first_name, info.last_name, info.postal_code)
            overview_page = info_page.continue_to_overview()

        with allure.step("4. Verify subtotal, tax, and total against our own computation"):
            subtotal = sum(parse_price(p) for p in overview_page.item_prices.all_inner_texts())
            expected_tax = calculate_tax(subtotal)
            expected_total = calculate_total(subtotal, expected_tax)
            assert parse_price(overview_page.subtotal_label.inner_text()) == subtotal
            assert parse_price(overview_page.tax_label.inner_text()) == expected_tax
            assert parse_price(overview_page.total_label.inner_text()) == expected_total

        with allure.step("5. Finish the order and expect the confirmation message"):
            complete_page = overview_page.finish()
            expect(complete_page.complete_header).to_have_text("Thank you for your order!")

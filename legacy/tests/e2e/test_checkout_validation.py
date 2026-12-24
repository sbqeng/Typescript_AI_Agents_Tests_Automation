import allure
import pytest
from playwright.sync_api import expect

from src.pages.inventory_page import InventoryPage

BACKPACK = "sauce-labs-backpack"


@pytest.mark.e2e
class TestCheckoutValidation:
    """The checkout information step blocks progress until every required field is filled."""

    @pytest.mark.parametrize(
        "first_name, last_name, postal_code, expected_error, missing_field",
        [
            pytest.param(
                "", "Doe", "12345", "Error: First Name is required", "first name", id="first_name"
            ),
            pytest.param(
                "John", "", "12345", "Error: Last Name is required", "last name", id="last_name"
            ),
            pytest.param(
                "John", "Doe", "", "Error: Postal Code is required", "postal code", id="postal_code"
            ),
            pytest.param(
                "", "", "", "Error: First Name is required", "all fields", id="all_empty"
            ),
        ],
    )
    def test_missing_required_field_blocks_checkout(
        self,
        logged_in_inventory_page: InventoryPage,
        first_name: str,
        last_name: str,
        postal_code: str,
        expected_error: str,
        missing_field: str,
    ) -> None:
        """Negative: continuing with any required field blank surfaces that field's error.

        When several are blank, SauceDemo reports the first missing field (first name),
        which the `all_empty` case pins down.
        """
        with allure.step("1. Add a product and advance to the checkout information step"):
            logged_in_inventory_page.add_to_cart(BACKPACK)
            info_page = logged_in_inventory_page.go_to_cart().go_to_checkout()
        with allure.step(f"2. Submit the form with {missing_field} missing"):
            info_page.fill_info(first_name, last_name, postal_code)
            info_page.continue_button.click()
        with allure.step(f"3. Expect error: {expected_error!r}"):
            expect(info_page.error_message).to_have_text(expected_error)

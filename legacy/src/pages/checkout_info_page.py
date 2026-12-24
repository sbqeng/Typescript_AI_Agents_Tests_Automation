from playwright.sync_api import Locator
from pages.base_page import BasePage
from pages.checkout_overview_page import CheckoutOverviewPage


class CheckoutInfoPage(BasePage):
    @property
    def first_name_input(self) -> Locator:
        return self.locator("first_name_input")

    @property
    def last_name_input(self) -> Locator:
        return self.locator("last_name_input")

    @property
    def postal_code_input(self) -> Locator:
        return self.locator("postal_code_input")

    @property
    def continue_button(self) -> Locator:
        return self.locator("continue_button")

    @property
    def error_message(self) -> Locator:
        return self.locator("error_message")

    def fill_info(self, first_name: str, last_name: str, postal_code: str) -> None:
        """Fill the checkout information form without submitting it."""
        self.first_name_input.fill(first_name)
        self.last_name_input.fill(last_name)
        self.postal_code_input.fill(postal_code)

    def continue_to_overview(self) -> CheckoutOverviewPage:
        """Submit the checkout information form."""
        self.continue_button.click()
        return CheckoutOverviewPage(self.page)

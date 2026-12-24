from playwright.sync_api import Locator

from pages.base_page import BasePage
from pages.checkout_complete_page import CheckoutCompletePage


class CheckoutOverviewPage(BasePage):
    @property
    def item_names(self) -> Locator:
        return self.locator("item_names")

    @property
    def item_prices(self) -> Locator:
        return self.locator("item_prices")

    @property
    def subtotal_label(self) -> Locator:
        return self.locator("subtotal_label")

    @property
    def tax_label(self) -> Locator:
        return self.locator("tax_label")

    @property
    def total_label(self) -> Locator:
        return self.locator("total_label")

    @property
    def finish_button(self) -> Locator:
        return self.locator("finish_button")

    def finish(self) -> CheckoutCompletePage:
        """Complete the order."""
        self.finish_button.click()
        return CheckoutCompletePage(self.page)

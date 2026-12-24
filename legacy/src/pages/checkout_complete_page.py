from playwright.sync_api import Locator

from pages.base_page import BasePage


class CheckoutCompletePage(BasePage):
    @property
    def complete_header(self) -> Locator:
        return self.locator("complete_header")

    @property
    def back_home_button(self) -> Locator:
        return self.locator("back_home_button")

from __future__ import annotations

from typing import TYPE_CHECKING

from playwright.sync_api import Locator

from pages.base_page import BasePage

if TYPE_CHECKING:
    from pages.checkout_info_page import CheckoutInfoPage
    from pages.inventory_page import InventoryPage


class CartPage(BasePage):
    @property
    def item_names(self) -> Locator:
        return self.locator("item_names")

    @property
    def item_prices(self) -> Locator:
        return self.locator("item_prices")

    @property
    def checkout_button(self) -> Locator:
        return self.locator("checkout_button")

    @property
    def continue_shopping_button(self) -> Locator:
        return self.locator("continue_shopping_button")

    def remove(self, product_slug: str) -> None:
        """Remove a product from the cart by its slug."""
        self.locator("remove_button", slug=product_slug).click()

    def go_to_checkout(self) -> CheckoutInfoPage:
        """Proceed to the checkout information step."""
        from pages.checkout_info_page import CheckoutInfoPage

        self.checkout_button.click()
        return CheckoutInfoPage(self.page)

    def continue_shopping(self) -> InventoryPage:
        """Return to the inventory page."""
        from pages.inventory_page import InventoryPage

        self.continue_shopping_button.click()
        return InventoryPage(self.page)

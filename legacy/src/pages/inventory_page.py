from playwright.sync_api import Locator

from pages.base_page import BasePage
from pages.cart_page import CartPage
from pages.login_page import LoginPage


class InventoryPage(BasePage):
    @property
    def sort_dropdown(self) -> Locator:
        return self.locator("sort_dropdown")

    @property
    def item_names(self) -> Locator:
        return self.locator("item_names")

    @property
    def item_prices(self) -> Locator:
        return self.locator("item_prices")

    @property
    def cart_badge(self) -> Locator:
        return self.locator("cart_badge")

    @property
    def cart_link(self) -> Locator:
        return self.locator("cart_link")

    @property
    def menu_button(self) -> Locator:
        # The burger button has no data-test attribute, so use its accessible role/name.
        return self.page.get_by_role("button", name="Open Menu")

    @property
    def logout_link(self) -> Locator:
        return self.locator("logout_link")

    def sort_by(self, option_value: str, timeout: float | None = None) -> None:
        """Select a sort order: 'az', 'za', 'lohi', or 'hilo'.

        `timeout` (ms) is forwarded to Playwright; pass a small value to fail fast when
        asserting that an unknown option is rejected.
        """
        kwargs = {} if timeout is None else {"timeout": timeout}
        self.sort_dropdown.select_option(option_value, **kwargs)

    def add_to_cart(self, product_slug: str) -> None:
        """Add a product to the cart by its slug, e.g. 'sauce-labs-backpack'."""
        self.locator("add_to_cart_button", slug=product_slug).click()

    def remove_from_cart(self, product_slug: str) -> None:
        """Remove a product already in the cart by its slug."""
        self.locator("remove_button", slug=product_slug).click()

    def cart_item_count(self) -> int:
        """Return the number shown on the cart badge, or 0 if the cart is empty."""
        if self.cart_badge.count() == 0:
            return 0
        return int(self.cart_badge.inner_text())

    def logout(self) -> LoginPage:
        """Open the burger menu, click Logout, and return the login page."""
        self.menu_button.click()
        self.logout_link.click()
        return LoginPage(self.page)

    def go_to_cart(self) -> CartPage:
        """Navigate to the cart page."""
        self.cart_link.click()
        return CartPage(self.page)

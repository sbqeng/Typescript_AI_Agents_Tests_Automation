import allure
import pytest
from playwright.sync_api import expect

from src.pages.inventory_page import InventoryPage

BACKPACK = "sauce-labs-backpack"
BIKE_LIGHT = "sauce-labs-bike-light"
ONESIE = "sauce-labs-onesie"


@pytest.mark.e2e
class TestCartManagement:
    """Adding/removing products updates the cart badge and the items shown on the cart page."""

    @pytest.mark.parametrize(
        "slugs, expected_count",
        [
            pytest.param([], 0, id="empty_cart_has_no_badge"),  # edge: fresh cart
            pytest.param([BACKPACK], 1, id="one_item"),
            pytest.param([BACKPACK, BIKE_LIGHT], 2, id="two_items"),
            pytest.param([BACKPACK, BIKE_LIGHT, ONESIE], 3, id="three_items"),
        ],
    )
    def test_badge_counts_added_items(
        self, logged_in_inventory_page: InventoryPage, slugs: list[str], expected_count: int
    ) -> None:
        """The badge equals the number of distinct products added (and is absent at zero)."""
        page = logged_in_inventory_page
        with allure.step(f"1. Add {len(slugs)} product(s) to the cart"):
            for slug in slugs:
                page.add_to_cart(slug)
        with allure.step(f"2. Assert the cart badge reads {expected_count}"):
            assert page.cart_item_count() == expected_count

    @pytest.mark.parametrize(
        "slugs",
        [
            pytest.param([BACKPACK], id="one_item"),
            pytest.param([BACKPACK, BIKE_LIGHT], id="two_items"),
        ],
    )
    def test_removing_items_from_inventory_clears_badge(
        self, logged_in_inventory_page: InventoryPage, slugs: list[str]
    ) -> None:
        """Adding then removing every item returns the badge to empty (count 0)."""
        page = logged_in_inventory_page
        with allure.step(f"1. Add then remove {len(slugs)} product(s)"):
            for slug in slugs:
                page.add_to_cart(slug)
            for slug in slugs:
                page.remove_from_cart(slug)
        with allure.step("2. Assert the cart badge is empty"):
            assert page.cart_item_count() == 0

    @pytest.mark.parametrize(
        "slugs, expected_names",
        [
            pytest.param([BACKPACK], ["Sauce Labs Backpack"], id="single"),
            pytest.param(
                [BACKPACK, BIKE_LIGHT],
                ["Sauce Labs Backpack", "Sauce Labs Bike Light"],
                id="multiple",
            ),
        ],
    )
    def test_added_items_appear_on_cart_page(
        self, logged_in_inventory_page: InventoryPage, slugs: list[str], expected_names: list[str]
    ) -> None:
        """Items added on the inventory page are listed, by name, on the cart page."""
        page = logged_in_inventory_page
        with allure.step(f"1. Add {len(slugs)} product(s)"):
            for slug in slugs:
                page.add_to_cart(slug)
        with allure.step("2. Open the cart page"):
            cart_page = page.go_to_cart()
        with allure.step(f"3. Assert the cart lists {expected_names}"):
            expect(cart_page.item_names).to_have_text(expected_names)

    @pytest.mark.parametrize(
        "slug_to_remove, expected_remaining",
        [
            pytest.param(BACKPACK, ["Sauce Labs Bike Light"], id="remove_backpack"),
            pytest.param(BIKE_LIGHT, ["Sauce Labs Backpack"], id="remove_bike_light"),
        ],
    )
    def test_removing_one_item_on_cart_page(
        self,
        logged_in_inventory_page: InventoryPage,
        slug_to_remove: str,
        expected_remaining: list[str],
    ) -> None:
        """Removing one of several items on the cart page leaves exactly the others behind."""
        page = logged_in_inventory_page
        with allure.step("1. Add the backpack and the bike light"):
            page.add_to_cart(BACKPACK)
            page.add_to_cart(BIKE_LIGHT)
        with allure.step("2. Open the cart page"):
            cart_page = page.go_to_cart()
        with allure.step(f"3. Remove '{slug_to_remove}'"):
            cart_page.remove(slug_to_remove)
        with allure.step(f"4. Assert the remaining items are {expected_remaining}"):
            expect(cart_page.item_names).to_have_text(expected_remaining)

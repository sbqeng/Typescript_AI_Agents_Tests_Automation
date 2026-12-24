from playwright.sync_api import Locator

from pages.base_page import BasePage


class LoginPage(BasePage):
    @property
    def username_input(self) -> Locator:
        return self.locator("username_input")

    @property
    def password_input(self) -> Locator:
        return self.locator("password_input")

    @property
    def login_button(self) -> Locator:
        return self.locator("login_button")

    @property
    def error_message(self) -> Locator:
        return self.locator("error_message")

    def open(self) -> None:
        """Navigate to the login page."""
        self.goto("/")

    def login(self, username: str, password: str) -> None:
        """Fill credentials and submit the login form."""
        self.username_input.fill(username)
        self.password_input.fill(password)
        self.login_button.click()

import allure
import pytest
from playwright.sync_api import expect

from src.data.users import (
    ERROR_USER,
    LOCKED_OUT_USER,
    PASSWORD,
    PERFORMANCE_GLITCH_USER,
    PROBLEM_USER,
    STANDARD_USER,
    VISUAL_USER,
)
from src.pages.base_page import BASE_URL
from src.pages.login_page import LoginPage


@pytest.mark.e2e
class TestLogin:
    """Login outcomes for the accepted accounts and for every way the form can be rejected."""

    @pytest.mark.parametrize(
        "user",
        [
            pytest.param(STANDARD_USER, id="standard_user"),
            pytest.param(PROBLEM_USER, id="problem_user"),
            pytest.param(PERFORMANCE_GLITCH_USER, id="performance_glitch_user"),
            pytest.param(ERROR_USER, id="error_user"),
            pytest.param(VISUAL_USER, id="visual_user"),
        ],
    )
    def test_accepted_users_reach_inventory(self, login_page: LoginPage, user) -> None:
        """Every non-locked account authenticates and is redirected to the inventory page.

        Their quirks (broken images, injected errors, visual bugs) only surface after login,
        so the login step itself must succeed for all five.
        """
        with allure.step(f"1. Log in as {user.username}"):
            login_page.login(user.username, user.password)
        with allure.step("2. Expect redirect to /inventory.html"):
            expect(login_page.page).to_have_url(f"{BASE_URL}/inventory.html")

    @pytest.mark.parametrize(
        "username, password, expected_error, case_id",
        [
            pytest.param(
                LOCKED_OUT_USER.username,
                PASSWORD,
                "Epic sadface: Sorry, this user has been locked out.",
                "locked-out user",
                id="locked_out",
            ),
            pytest.param(
                STANDARD_USER.username,
                "wrong_password",
                "Epic sadface: Username and password do not match any user in this service",
                "wrong password",
                id="wrong_password",
            ),
            pytest.param(
                "",
                PASSWORD,
                "Epic sadface: Username is required",
                "missing username",
                id="empty_username",
            ),
            pytest.param(
                STANDARD_USER.username,
                "",
                "Epic sadface: Password is required",
                "missing password",
                id="empty_password",
            ),
            pytest.param(
                "",
                "",
                "Epic sadface: Username is required",
                "both fields empty",
                id="empty_both",
            ),
        ],
    )
    def test_invalid_login_shows_error(
        self,
        login_page: LoginPage,
        username: str,
        password: str,
        expected_error: str,
        case_id: str,
    ) -> None:
        """Negative: locked-out, wrong, and missing-field submissions each surface their error."""
        with allure.step(f"1. Attempt login with {case_id}"):
            login_page.login(username, password)
        with allure.step(f"2. Expect error: {expected_error!r}"):
            expect(login_page.error_message).to_have_text(expected_error)

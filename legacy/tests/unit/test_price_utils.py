import allure
import pytest
from src.utils.price_utils import calculate_tax, calculate_total, parse_price


@pytest.mark.unit
class TestParsePrice:
    """`parse_price` turns UI price text (e.g. '$29.99', 'Item total: $45.98') into a float."""

    @pytest.mark.parametrize(
        "price_text, expected",
        [
            ("$29.99", 29.99),
            ("$9.99", 9.99),
            ("$0.00", 0.0),
            ("$30", 30.0),  # edge: whole number, no decimals
            ("$-5.00", -5.0),  # edge: negative amount
            ("$ 29.99", 29.99),  # edge: space after the sign (float() tolerates it)
            ("30.00", 30.0),  # edge: no '$' at all still parses
            ("$$29.99", 29.99),  # edge: stray extra '$'
            ("Item total: $45.98", 45.98),  # label prefix
            ("Total: $49.66", 49.66),
        ],
    )
    def test_parses_valid_price_text(self, price_text: str, expected: float) -> None:
        """Any string whose final '$'-delimited segment is a valid number parses to that number."""
        with allure.step(f"1. Parse the price text {price_text!r}"):
            result = parse_price(price_text)
        with allure.step(f"2. Expect the numeric value {expected}"):
            assert result == expected

    @pytest.mark.parametrize(
        "price_text",
        [
            "",  # empty string
            "$",  # sign only, nothing after it
            "$12.99 USD",  # trailing non-numeric text
            "$1,299.99",  # thousands separator — float() cannot parse the comma
            "free",  # no number at all
        ],
    )
    def test_rejects_unparseable_text(self, price_text: str) -> None:
        """Text with no valid number after the final '$' must raise, not return a silent wrong value."""
        with allure.step(f"1. Parse invalid price text {price_text!r} and expect ValueError"):
            with pytest.raises(ValueError):
                parse_price(price_text)


@pytest.mark.unit
class TestCalculateTax:
    """`calculate_tax` returns the subtotal * 8%, rounded to cents."""

    @pytest.mark.parametrize(
        "subtotal, expected_tax",
        [
            (0.0, 0.0),  # edge: no items
            (100.0, 8.0),
            (9.99, 0.8),  # rounds round(0.7992, 2)
            (29.99, 2.4),  # rounds round(2.3992, 2)
            (45.98, 3.68),  # backpack + bolt t-shirt subtotal from the e2e journey
            (-10.0, -0.8),  # edge: negative subtotal yields negative tax (no clamping)
        ],
    )
    def test_calculates_rounded_tax(self, subtotal: float, expected_tax: float) -> None:
        """Tax is subtotal * 0.08 rounded to two decimals, including the fractional-cent cases."""
        with allure.step(f"1. Calculate tax on a subtotal of {subtotal}"):
            result = calculate_tax(subtotal)
        with allure.step(f"2. Expect {expected_tax}"):
            assert result == expected_tax


@pytest.mark.unit
class TestCalculateTotal:
    """`calculate_total` sums subtotal and tax, rounded to cents."""

    @pytest.mark.parametrize(
        "subtotal, tax, expected_total",
        [
            (45.98, 3.68, 49.66),
            (0.0, 0.0, 0.0),  # edge: empty order
            (0.1, 0.2, 0.3),  # edge: round() tames float drift (0.1 + 0.2 == 0.30000000000000004)
            (-10.0, -0.8, -10.8),  # edge: negatives flow through
        ],
    )
    def test_sums_subtotal_and_tax(
        self, subtotal: float, tax: float, expected_total: float
    ) -> None:
        """The total is round(subtotal + tax, 2), so binary-float drift never leaks into the result."""
        with allure.step(f"1. Add tax {tax} to subtotal {subtotal}"):
            result = calculate_total(subtotal, tax)
        with allure.step(f"2. Expect {expected_total}"):
            assert result == expected_total

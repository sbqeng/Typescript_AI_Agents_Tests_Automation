TAX_RATE = 0.08


def parse_price(price_text: str) -> float:
    """Convert a displayed price like '$29.99' or 'Item total: $45.98' into a float."""
    return float(price_text.split("$")[-1])


def calculate_tax(subtotal: float) -> float:
    """Return the 8% sales tax SauceDemo applies to a subtotal, rounded to cents."""
    return round(subtotal * TAX_RATE, 2)


def calculate_total(subtotal: float, tax: float) -> float:
    """Return the final order total for a subtotal and its tax."""
    return round(subtotal + tax, 2)

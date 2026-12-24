from dataclasses import dataclass
from faker import Faker

_faker = Faker()


@dataclass(frozen=True)
class CheckoutInfo:
    first_name: str
    last_name: str
    postal_code: str


def random_checkout_info() -> CheckoutInfo:
    """Generate a valid, random first/last name and postal code for the checkout form."""
    return CheckoutInfo(
        first_name=_faker.first_name(),
        last_name=_faker.last_name(),
        postal_code=_faker.postcode(),
    )

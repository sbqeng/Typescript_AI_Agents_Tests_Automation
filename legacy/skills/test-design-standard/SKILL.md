---
name: test-design-standard
description: The shape every test in this suite must follow — class, marker, parametrize, positive/negative/edge cases, docstrings, numbered Allure steps, imports and assertions.
---
# Test design standard

Every test file you write MUST follow these rules. Existing tests under `tests/` follow them — read one with `read_file` (e.g. `e2e/test_cart_management.py`) and copy its shape.

## File location and running
- Your file tools work relative to `tests/`. Write to `unit/test_<x>.py`, `api/test_<x>.py` or `e2e/test_<x>.py` — never to the `tests/` root, never outside it.
- Run one file with `run_shell("pytest -q e2e/test_<x>.py")`. Run a level with `pytest -q -m e2e`.
- Before adding a new file, `list_dir` the level folder. If a test class for the same behaviour already exists, extend its parametrize list instead of creating a duplicate.

## Structure
1. One class per behaviour, named `Test<Behaviour>`. The class carries exactly ONE marker: `@pytest.mark.unit`, `@pytest.mark.api` or `@pytest.mark.e2e`. Methods do not repeat it.
2. Every test method is `@pytest.mark.parametrize`d. Use `pytest.param(..., id="readable_id")` for each case.
3. Cover positive, negative AND edge cases. Negative cases assert the exact error text or exact exception — never a vague check.
4. Docstring on the class (what is under test) and on every method (the rule being verified).
5. The method body is split into numbered Allure steps, restarting at 1 in each method:
   `with allure.step("1. Add the item to the cart"):` then `with allure.step("2. Assert the badge reads 1"):`

## Imports
- Test files import library code with the `src.` prefix: `from src.pages.inventory_page import InventoryPage`, `from src.data.users import STANDARD_USER`.
- Always `import allure`, `import pytest`; for UI assertions `from playwright.sync_api import expect`.

## Assertions and waiting
- UI: web-first assertions only — `expect(locator).to_have_text(...)`, `to_have_count(...)`, `to_be_visible()`.
- NEVER `page.wait_for_timeout(...)` or `time.sleep(...)`. If you need to wait, assert on the thing you are waiting for.

## Forbidden
- `@allure.feature`, `@allure.story`, `@allure.title`, `@allure.severity`.
- Unparametrized test functions, module-level `def test_...` outside a class.
- Locator strings (`'[data-test=...]'`, CSS, XPath) in test files.

## Minimal template
```python
import allure
import pytest
from playwright.sync_api import expect

from src.pages.inventory_page import InventoryPage


@pytest.mark.e2e
class TestSomething:
    """What behaviour of which screen is under test."""

    @pytest.mark.parametrize(
        "slug, expected",
        [
            pytest.param("sauce-labs-backpack", 1, id="one_item"),
        ],
    )
    def test_rule_name(self, logged_in_inventory_page: InventoryPage, slug: str, expected: int) -> None:
        """The rule being verified, and why the edge/negative cases matter."""
        page = logged_in_inventory_page
        with allure.step("1. Act"):
            page.add_to_cart(slug)
        with allure.step(f"2. Assert the badge reads {expected}"):
            assert page.cart_item_count() == expected
```

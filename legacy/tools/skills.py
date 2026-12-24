"""Skills: reusable markdown instructions that agents load into their context.

A skill is a folder `skills/<name>/` at the repo root holding a `SKILL.md` with YAML-style
frontmatter (`name`, `description`) and a markdown body. Skills live outside `WORKSPACE_DIR`
on purpose: agents can read them through this module but can never edit them with
`write_file`.

Two ways to give an agent a skill:
- `preload_skills("a", "b")` at agent construction — the full text goes into the agent's
  instructions, so it is always in context. Most reliable, especially for small local models.
- the `load_skill` tool — the agent sees `skills_catalog()` and fetches a skill on demand.

A skill body may contain `{{provider_name}}` placeholders. They are filled at load time by
the functions in `_PROVIDERS`, so generated content (like the page-object index) is never
stale. Providers read the real source with `ast`, never by importing it.
"""

import ast
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SKILLS_DIR = REPO_ROOT / "skills"
PAGES_DIR = REPO_ROOT / "src" / "pages"
CONFTEST = REPO_ROOT / "tests" / "conftest.py"
DATA_DIR = REPO_ROOT / "src" / "data"

_FRONTMATTER = re.compile(r"\A---\n(.*?)\n---\n?(.*)\Z", re.DOTALL)
_PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")


def _parse(text: str) -> tuple[dict[str, str], str]:
    match = _FRONTMATTER.match(text)
    if not match:
        return {}, text
    meta = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip()
    return meta, match.group(2)


def _skill_file(name: str) -> Path | None:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", name):
        return None
    path = SKILLS_DIR / name / "SKILL.md"
    return path if path.is_file() else None


def available_skills() -> dict[str, str]:
    """Return {skill name: description} for every skill folder."""
    skills = {}
    for path in sorted(SKILLS_DIR.glob("*/SKILL.md")):
        meta, _ = _parse(path.read_text(encoding="utf-8"))
        skills[path.parent.name] = meta.get("description", "")
    return skills


def skills_catalog() -> str:
    """A short list of skills, to put in an agent's instructions alongside `load_skill`."""
    lines = [f"- {name}: {desc}" for name, desc in available_skills().items()]
    return "Available skills (call load_skill(name) to read one):\n" + "\n".join(lines)


def render_skill(name: str) -> str:
    """Return a skill's body with placeholders filled. Raises if the skill does not exist."""
    path = _skill_file(name)
    if path is None:
        raise FileNotFoundError(f"Unknown skill '{name}'. Known: {', '.join(available_skills())}")
    _, body = _parse(path.read_text(encoding="utf-8"))

    def fill(match: re.Match) -> str:
        provider = _PROVIDERS.get(match.group(1))
        if provider is None:
            return match.group(0)
        try:
            return provider()
        except Exception as error:  # a broken provider must not take the agent down
            return f"(could not generate {match.group(1)}: {error})"

    return _PLACEHOLDER.sub(fill, body).strip()


def preload_skills(*names: str) -> str:
    """Concatenate skills into one block for an agent's `instructions`.

    Raises on an unknown name, so a typo fails at startup rather than silently
    giving the agent no skill.
    """
    blocks = [f'<skill name="{name}">\n{render_skill(name)}\n</skill>' for name in names]
    return "\n\n".join(blocks)


def load_skill(name: str) -> str:
    """Load a skill by name and return its full instructions. Use the names from the skills catalog."""
    try:
        return render_skill(name)
    except (FileNotFoundError, OSError) as error:
        return f"Error: {error}"


# ---------------------------------------------------------------- providers


def _annotation(node: ast.expr | None) -> str:
    return "" if node is None else f" -> {ast.unparse(node)}"


def _params(func: ast.FunctionDef) -> str:
    args = [a for a in func.args.args if a.arg != "self"]
    parts = []
    defaults = [None] * (len(args) - len(func.args.defaults)) + list(func.args.defaults)
    for arg, default in zip(args, defaults):
        text = arg.arg + (f": {ast.unparse(arg.annotation)}" if arg.annotation else "")
        if default is not None:
            text += f" = {ast.unparse(default)}"
        parts.append(text)
    return ", ".join(parts)


def _first_doc_line(node: ast.AST) -> str:
    doc = ast.get_docstring(node) or ""
    return doc.strip().splitlines()[0] if doc.strip() else ""


def _page_object_index() -> str:
    out = []
    for path in sorted(PAGES_DIR.glob("*_page.py")):
        if path.name == "base_page.py":
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for cls in (n for n in tree.body if isinstance(n, ast.ClassDef)):
            module = f"src.pages.{path.stem}"
            out.append(f"### {cls.name}  (`from {module} import {cls.name}`)")
            props, methods = [], []
            for item in cls.body:
                if not isinstance(item, ast.FunctionDef) or item.name.startswith("_"):
                    continue
                is_prop = any(isinstance(d, ast.Name) and d.id == "property" for d in item.decorator_list)
                if is_prop:
                    props.append(item.name)
                else:
                    doc = _first_doc_line(item)
                    sig = f"{item.name}({_params(item)}){_annotation(item.returns)}"
                    methods.append(f"- `{sig}`" + (f" — {doc}" if doc else ""))
            if props:
                out.append("Locator properties (use with `expect(...)`): " + ", ".join(f"`{p}`" for p in props))
            if methods:
                out.append("Methods:")
                out.extend(methods)
            out.append("")
    out.append("Every page object also has `goto(path: str = '/')` and `.page` (the Playwright Page).")
    out.append("")
    out.append(_fixtures_index())
    out.append("")
    out.append(_data_index())
    return "\n".join(out).strip()


def _fixtures_index() -> str:
    tree = ast.parse(CONFTEST.read_text(encoding="utf-8"))
    lines = ["### Fixtures (tests/conftest.py) — request them as test parameters"]
    for func in (n for n in tree.body if isinstance(n, ast.FunctionDef)):
        is_fixture = any("fixture" in ast.unparse(d) for d in func.decorator_list)
        if is_fixture:
            lines.append(f"- `{func.name}`{_annotation(func.returns)}")
    lines.append("- `page` (from pytest-playwright) — only pass it to fixtures; do not drive it directly in tests")
    return "\n".join(lines)


def _data_index() -> str:
    lines = ["### Test data"]
    users = ast.parse((DATA_DIR / "users.py").read_text(encoding="utf-8"))
    names = [
        t.id
        for node in users.body
        if isinstance(node, ast.Assign)
        for t in node.targets
        if isinstance(t, ast.Name) and t.id.endswith("_USER")
    ]
    lines.append(f"- `from src.data.users import ...`: {', '.join(f'`{n}`' for n in names)} (each has `.username`, `.password`)")
    factory = ast.parse((DATA_DIR / "checkout_factory.py").read_text(encoding="utf-8"))
    for func in (n for n in factory.body if isinstance(n, ast.FunctionDef) and not n.name.startswith("_")):
        lines.append(
            f"- `from src.data.checkout_factory import {func.name}` → `{func.name}(){_annotation(func.returns)}`"
            " with `.first_name`, `.last_name`, `.postal_code`"
        )
    return "\n".join(lines)


_PROVIDERS = {
    "page_object_index": _page_object_index,
}

"""Rule 2 of buildPlan.md section 5.2: only the gateway may call a text model."""

import ast
from pathlib import Path

import pytest

PRISM = Path(__file__).parents[2] / "prism"
CLIENT = "gateway/client.py"
MODEL_PACKAGES = (
    "google.genai",
    "google.generativeai",
    "openai",
    "anthropic",
    "litellm",
    "langchain",
    "pydantic_ai.models",
    "pydantic_ai.providers",
    "pydantic_ai.direct",
    "pydantic_ai.agent",
)
# Names that can start a call when taken from a package that is otherwise fine to import.
MODEL_NAMES = {("google", "genai"), ("pydantic_ai", "Agent"), ("pydantic_ai", "models")}
# Trace settings only: they can't call anything.
ALLOWED = {
    ("gateway/tracing.py", "pydantic_ai.models.instrumented"),
    # Runs the agent loop, but only with the client's GuardedModel.
    ("gateway/service.py", "pydantic_ai.Agent"),
}


def model_imports(source: str) -> list[str]:
    found = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            found += [name.name for name in node.names if name.name == "pydantic_ai"]
            found += [name.name for name in node.names if name.name.startswith(MODEL_PACKAGES)]
        elif isinstance(node, ast.ImportFrom) and node.module:
            if node.module.startswith(MODEL_PACKAGES):
                found.append(node.module)
            found += [
                f"{node.module}.{name.name}"
                for name in node.names
                if (node.module, name.name) in MODEL_NAMES
            ]
    if "generativelanguage.googleapis.com" in source:
        found.append("Gemini address")
    return found


def test_no_other_module_can_call_a_text_model() -> None:
    files = {path.relative_to(PRISM).as_posix(): path for path in PRISM.rglob("*.py")}
    assert model_imports(files[CLIENT].read_text()), "the check no longer sees the client"

    offenders = [
        (name, module)
        for name, path in files.items()
        if name != CLIENT
        for module in model_imports(path.read_text())
        if (name, module) not in ALLOWED
    ]

    assert offenders == []


@pytest.mark.parametrize(
    "line",
    [
        "from google import genai",
        "import google.genai as g",
        "from pydantic_ai import Agent",
        "import pydantic_ai",
        "from pydantic_ai.models.google import GoogleModel",
        "import openai",
        'URL = "https://generativelanguage.googleapis.com/v1"',
    ],
)
def test_the_check_catches_a_planted_import(line: str) -> None:
    assert model_imports(line)

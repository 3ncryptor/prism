"""The note about a list of tools under a project name. Spec: buildPlan.md section 17.1."""

from prism.engine.code_marks import names_many_tools
from tests.build import entry, item


def test_many_tools_in_few_words_is_noted() -> None:
    names = ["react", "docker", "mongodb", "python", "java"]
    items = [item(name, "MUST", name) for name in names]
    many = dict.fromkeys(names, "USED")
    assert names_many_tools(entry("p", "PROJECT", many), items)
    assert not names_many_tools(entry("p", "PROJECT", dict.fromkeys(names[:4], "USED")), items)
    assert not names_many_tools(entry("p", "SKILL_LIST", many), items)
    long = entry("p", "PROJECT", many).model_copy(update={"text": "word " * 40})
    assert not names_many_tools(long, items)

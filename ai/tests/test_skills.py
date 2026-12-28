import time

import pytest

from prism.documents.skills import Skill, SkillList, default_skills

SKILLS = default_skills()


def names(text: str, is_list: bool = False) -> list[str]:
    return [found.name for found in SKILLS.find(text, is_list)]


def test_every_skill_is_found_under_every_alias() -> None:
    missed = [
        written
        for skill in SKILLS.by_name.values()
        for written in (skill.label, skill.name, *skill.aliases)
        if skill.name not in names(f"Tools: {written}, other", is_list=True)
        or SKILLS.standard_name(written) != skill.name
    ]
    assert missed == []


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Built with Next.js, React Native and C++.", ["next.js", "react native", "c++"]),
        ("Next-JS / next js / NEXTJS", ["next.js"] * 3),
        ("Wrote RESTful APIs in Node.js.", ["rest apis", "node.js"]),
        ("JavaScript, not Java", ["javascript", "java"]),
        ("C/C++, C#", ["c", "c++", "c#"]),
        ("Deployed on K8s", ["deployment", "kubernetes"]),
        ("Two dashboards and three microservices", ["dashboards", "microservices"]),
    ],
)
def test_finds_names_as_people_write_them(text: str, expected: list[str]) -> None:
    assert names(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "I react to feedback and excel at sports",
        "Go to the next level , a Swift reply",
        "Grade C in class, vitamin C",
        "Rust removal, express delivery",
        "My email is go@site.io and site.py.example",
        "Scalable, pythonic, reactive",
    ],
)
def test_ordinary_words_are_not_skills(text: str) -> None:
    assert names(text) == []


def test_short_names_count_when_the_text_is_about_technology() -> None:
    assert names("Wrote the service in Go") == ["go"]
    assert names("Cleaned survey data with R and Excel") == ["r", "excel"]
    assert names("go, r, c", is_list=True) == ["go", "r", "c"]


def test_implied_skills_go_one_way() -> None:
    assert {"react", "javascript"} <= SKILLS.with_implied(["next.js"])
    assert "next.js" not in SKILLS.with_implied(["react"])
    # Knowing "databases" in general doesn't prove a named one.
    assert SKILLS.with_implied(["databases"]) == {"databases"}
    assert SKILLS.with_implied(["not a skill"]) == {"not a skill"}


def test_positions_point_at_the_words_in_the_text() -> None:
    text = "First line\nUsed K8s daily"
    (found,) = SKILLS.find(text)
    assert text[found.start : found.end] == "K8s"


def test_a_list_with_a_mistake_is_refused() -> None:
    with pytest.raises(ValueError, match="belongs to two"):
        SkillList(
            [
                Skill(name="a", label="A", group="x", aliases=("z",)),
                Skill(name="b", label="B", group="x", aliases=("z",)),
            ]
        )
    with pytest.raises(ValueError, match="unknown skills"):
        SkillList([Skill(name="a", label="A", group="x", implies=("b",))])


def test_a_long_text_is_read_quickly() -> None:
    start = time.perf_counter()
    SKILLS.find("word go react next " * 10_000 + "\n" + "a" * 100_000)
    assert time.perf_counter() - start < 3

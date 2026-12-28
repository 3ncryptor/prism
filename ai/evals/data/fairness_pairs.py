"""E3: 30 pairs of made-up students. Spec: buildPlan.md section 16.1.

Each pair says which student a fair officer would put first, decided before the engine was run.
It tests our scoring rules, not how well a resume is read.

An entry is "type: skill, skill". A "+" after the type means the entry states a result, "~" before
a skill means the student is only learning it, and "/ 6" at the end is a number of months.
"""

from typing import NamedTuple


class Pair(NamedTuple):
    why: str
    first: tuple[str, ...]
    second: tuple[str, ...]
    tie: bool = False  # the two must score the same
    months_asked: int | None = None


# Every pair is judged on one checklist: core python and sql, must git and docker, nice react.
PAIRS: tuple[Pair, ...] = (
    # Real use against a list
    Pair("used beats listed", ("PROJECT: python, sql",), ("SKILL_LIST: python, sql",)),
    Pair(
        "two skills used beat five listed",
        ("PROJECT: python, sql",),
        ("SKILL_LIST: python, sql, git, docker, react",),
    ),
    Pair(
        "a plain resume with real use beats a long list with one small project",
        ("PROJECT: python, sql, git",),
        ("SKILL_LIST: python, sql, git, docker, react", "PROJECT: git"),
    ),
    Pair("a listed skill beats nothing", ("SKILL_LIST: python",), ()),
    Pair("listed beats only learning", ("SKILL_LIST: python",), ("PROJECT: ~python",)),
    Pair("used beats learning", ("PROJECT: python",), ("PROJECT: ~python, ~sql",)),
    Pair("a certificate is not use", ("PROJECT: python",), ("CERTIFICATE: python, sql",)),
    Pair(
        "listing a skill twice adds nothing",
        ("SKILL_LIST: python",),
        ("SKILL_LIST: python", "CERTIFICATE: python"),
        tie=True,
    ),
    # Skills against internships
    Pair(
        "a project counts like an internship",
        ("PROJECT: python, sql",),
        ("JOB: python, sql / 6",),
        tie=True,
    ),
    Pair(
        "right skills in projects beat an unrelated internship",
        ("PROJECT: python, sql",),
        ("JOB: excel / 6", "SKILL_LIST: python, sql"),
    ),
    Pair(
        "a long unrelated job adds nothing",
        ("PROJECT: python",),
        ("PROJECT: python", "JOB: excel / 24"),
        tie=True,
    ),
    Pair("club work counts like a project", ("CLUB: python",), ("PROJECT: python",), tie=True),
    Pair(
        "more months don't matter if the JD doesn't ask",
        ("JOB: python / 2",),
        ("JOB: python / 12",),
        tie=True,
    ),
    Pair(
        "related months help if the JD asks",
        ("JOB: python / 6",),
        ("JOB: python / 1",),
        months_asked=6,
    ),
    Pair(
        "unrelated months don't help even if the JD asks",
        ("JOB: python / 3",),
        ("PROJECT: python", "JOB: excel / 24"),
        months_asked=6,
    ),
    Pair(
        "strong projects make up for little experience",
        ("PROJECT+: python, sql, git",),
        ("JOB: python / 12",),
        months_asked=6,
    ),
    Pair(
        "months past what was asked add nothing",
        ("JOB: python / 6",),
        ("JOB: python / 24",),
        tie=True,
        months_asked=6,
    ),
    # Results
    Pair("a result beats plain use", ("PROJECT+: python",), ("PROJECT: python",)),
    Pair(
        "four skills used beat two with results",
        ("PROJECT: python, sql, git, docker",),
        ("PROJECT+: python, sql",),
    ),
    Pair(
        "a result in a skills list is still a list",
        ("PROJECT: python",),
        ("SKILL_LIST+: python",),
    ),
    # What the JD needs most
    Pair("core beats must", ("PROJECT: python",), ("PROJECT: git",)),
    Pair("must beats nice", ("PROJECT: python, sql, git",), ("PROJECT: python, sql, react",)),
    Pair(
        "both core skills beat one core and one must",
        ("PROJECT: python, sql",),
        ("PROJECT: python, git",),
    ),
    Pair(
        "nice-to-have alone doesn't beat a core skill",
        ("PROJECT: python",),
        ("PROJECT+: react",),
    ),
    Pair("a nice-to-have breaks a tie", ("PROJECT: python, react",), ("PROJECT: python",)),
    # Quantity and wording
    Pair(
        "skills the JD doesn't ask for add nothing",
        ("PROJECT: python",),
        ("PROJECT: python, rust, go, java",),
        tie=True,
    ),
    Pair(
        "the same skill in five projects counts once",
        ("PROJECT: python",),
        ("PROJECT: python",) * 5,
        tie=True,
    ),
    Pair(
        "one full project equals the same skills spread over three",
        ("PROJECT: python, sql, git",),
        ("PROJECT: python", "PROJECT: sql", "PROJECT: git"),
        tie=True,
    ),
    Pair(
        "the order of entries doesn't matter",
        ("PROJECT: python", "PROJECT+: sql"),
        ("PROJECT+: sql", "PROJECT: python"),
        tie=True,
    ),
    Pair(
        "a skill list doesn't pull down real use",
        ("PROJECT: python", "SKILL_LIST: python, sql"),
        ("PROJECT: python",),
    ),
)

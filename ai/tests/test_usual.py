"""The usual criteria of a role fill what the JD leaves open, and never change what it says."""

from prism.documents.jd_draft import ItemsDraft
from prism.documents.jd_rules import DraftRules
from prism.documents.usual import UsualCriteria, UsualSkill, with_usual
from prism.models.checklist import MAX_ITEMS, BranchRule, CgpaRule, ChecklistItem

USUAL = UsualCriteria(
    role="AI",
    must_haves=(UsualSkill(name="python", label="Python"), UsualSkill(name="sql", label="SQL")),
    min_cgpa=7.0,
    branches=("CSE", "IT"),
)


def item(skill: str, kind: str = "MUST") -> ChecklistItem:
    return ChecklistItem(id=skill, kind=kind, text=skill, skills=(skill,), check="NAMED_SKILL")


def test_fills_a_jd_that_says_nothing() -> None:
    items, rules = with_usual(ItemsDraft(), DraftRules(), USUAL)

    assert [(one.text, one.kind, one.core) for one in items.items] == [
        ("Python", "MUST", False),
        ("SQL", "MUST", False),
    ]
    assert rules.rules == (CgpaRule(value=7), BranchRule(any_of=("CSE", "IT")))
    assert rules.notes == (
        "From your usual criteria for AI, because the JD does not say: "
        "CGPA at least 7, CSE or IT, Python as a must-have, SQL as a must-have",
    )


def test_the_jd_wins_and_the_note_says_where() -> None:
    from_jd = (CgpaRule(value=8), BranchRule(any_of=("IT", "CSE")))

    items, rules = with_usual(ItemsDraft((item("python", "NICE"),)), DraftRules(from_jd), USUAL)

    assert [(one.text, one.kind) for one in items.items] == [("python", "NICE"), ("SQL", "MUST")]
    assert rules.rules == from_jd
    assert rules.notes[1] == (
        "The JD counts where it differs from your usual criteria for AI: "
        "CGPA at least 8 (usually 7)"
    )


def test_shuts_nobody_out_when_a_sentence_of_the_jd_was_unclear() -> None:
    _, rules = with_usual(ItemsDraft(), DraftRules((), ("Read this line yourself",)), USUAL)

    assert [rule.blocking for rule in rules.rules] == [False, False]
    assert rules.notes[0] == "Read this line yourself"


def test_leaves_a_full_checklist_and_a_role_without_criteria_alone() -> None:
    full = ItemsDraft(tuple(item(f"skill {n}") for n in range(MAX_ITEMS)))

    assert len(with_usual(full, DraftRules(), USUAL)[0].items) == MAX_ITEMS
    assert with_usual(full, DraftRules(), UsualCriteria()) == (full, DraftRules())

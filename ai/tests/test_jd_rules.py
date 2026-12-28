"""A rule is drafted only from text that can mean one thing."""

import pytest

from prism.documents.branches import standard_branch
from prism.documents.jd_rules import draft_rules
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, ExperienceRule, Rule

CSE_IT = BranchRule(any_of=("CSE", "IT"))


@pytest.mark.parametrize(
    ("text", "years"),
    [
        ("2026", (2026,)),
        ("2026, 2027", (2026, 2027)),
        ("2027 & 2026 batches only", (2026, 2027)),
        ("Batch of 2027", (2027,)),
        ("2026-2027", (2026, 2027)),
        ("2026 \u2013 2027", (2026, 2027)),
    ],
)
def test_clear_graduation_years(text: str, years: tuple[int, ...]) -> None:
    drafted = draft_rules(text, "")
    assert (drafted.rules, drafted.notes) == ((BatchRule(any_of=years),), ())


@pytest.mark.parametrize(
    "text",
    [
        *("2023-2027", "2026-27", "2026 onwards", "Before 2027", "Final year", "Not 2026"),
        *("2026 or later", "2024 to 2027", "2026 (CSE), 2027 (others)", "26"),
    ],
)
def test_unclear_graduation_years_make_no_rule_and_say_so(text: str) -> None:
    drafted = draft_rules(text, "")
    assert drafted.rules == ()
    assert text in drafted.notes[0]


@pytest.mark.parametrize(
    ("text", "rules"),
    [
        ("Minimum 7.5 CGPA", (CgpaRule(value=7.5),)),
        ("CGPA >= 7", (CgpaRule(value=7),)),
        ("C.G.P.A. of 7.0 and above", (CgpaRule(value=7),)),
        ("CGPA: 6.5/10", (CgpaRule(value=6.5),)),
        ("7+ CGPA, no active backlogs", (CgpaRule(value=7),)),
        ("B.Tech CSE or IT only", (CSE_IT,)),
        ("Computer Science & Engineering, Information Technology", (CSE_IT,)),
        ("B.Tech CSE/IT. CGPA 8.", (CgpaRule(value=8), CSE_IT)),
        ("CSE/IT, 2027 batch, CGPA 7+", (BatchRule(any_of=(2027,)), CgpaRule(value=7), CSE_IT)),
        ("CGPA 7 or above, CSE or IT", (CgpaRule(value=7), CSE_IT)),
        ("Minimum 6 months internship experience", (ExperienceRule(value=6),)),
        ("1-2 years of experience", (ExperienceRule(value=12),)),
        ("All branches", ()),
        ("No CGPA cutoff", ()),
        ("Freshers", ()),
        ("0-1 years of experience", ()),
        ("", ()),
    ],
)
def test_clear_eligibility(text: str, rules: tuple[Rule, ...]) -> None:
    drafted = draft_rules("", text)
    assert drafted.rules == rules
    assert not any("Please check" in note for note in drafted.notes)


@pytest.mark.parametrize(
    "text",
    [
        # Another scale, or a number that belongs to something else
        *("3.2 GPA out of 4", "CGPA 75", "60% in 10th and 12th, 7 CGPA", "60% or 6.5 CGPA"),
        # A wish, a ceiling or the opposite
        *("CGPA above 7 preferred", "CGPA below 7 will not be considered", "CGPA up to 7"),
        *("CSE preferred", "Not for ECE students", "All branches except ECE"),
        # Different rules for different people
        *("CGPA of 7 for CSE", "CSE: 7, ECE: 8 CGPA", "7 CGPA for CSE, 8 for others"),
        *("CGPA 7 or CSE", "CGPA 7 or 2 years of experience"),
        # Not a list we can finish
        *("CSE, IT and related branches", "2+ years experience in Python", "Batch of 2023-2027"),
        *("2026 batch except ECE", "2026 - 2027 batch"),
    ],
)
def test_unclear_eligibility_makes_no_rule_and_says_so(text: str) -> None:
    drafted = draft_rules("", text)
    assert drafted.rules == ()
    assert any(text in note for note in drafted.notes)


@pytest.mark.parametrize(
    ("year", "eligibility"),
    [("2026", "2027 batch"), ("", "CGPA 7. CGPA 8."), ("", "CSE only. All branches."),
     ("", "Freshers. 1 year of experience.")],
)  # fmt: skip
def test_two_answers_to_one_question_make_no_rule(year: str, eligibility: str) -> None:
    drafted = draft_rules(year, eligibility)
    assert drafted.rules == ()
    assert "more than one" in drafted.notes[-1]


def test_an_unclear_sentence_removes_only_its_own_kind_of_rule() -> None:
    drafted = draft_rules("2027", "CSE or IT only. CGPA 7. CGPA 8 for ECE.")
    assert drafted.rules == (BatchRule(any_of=(2027,)),)
    assert draft_rules("2027", "CGPA 7. Must be fun.").rules == (
        BatchRule(any_of=(2027,)),
        CgpaRule(value=7),
    )


def test_experience_never_blocks() -> None:
    (rule,) = draft_rules("", "2 years of work experience is required").rules
    assert not rule.blocking


def test_backlogs_are_reported_because_no_rule_can_hold_them() -> None:
    drafted = draft_rules("", "No active backlogs. It is fun here.")
    assert drafted.rules == ()
    assert "Backlogs" in drafted.notes[0]


def test_a_branch_has_one_name() -> None:
    assert standard_branch("Computer Science & Engineering") == "CSE"
    assert standard_branch(" ece ") == "ECE"
    assert standard_branch("Astrology") is None

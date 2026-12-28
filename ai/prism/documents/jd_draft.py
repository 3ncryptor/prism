"""From the model's draft, or without a model, to checklist items. No AI call happens here.

Spec: buildPlan.md section 10.0, step 3, and the "JD draft" row of section 15.1.
"""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from itertools import pairwise
from typing import Literal

from prism.documents.quotes import find_quote
from prism.documents.skills import FoundSkill, SkillList
from prism.documents.unfair import is_unfair, split_sentences, unfair_sentences
from prism.models.checklist import MAX_CORE, MAX_ITEMS, ChecklistItem
from prism.models.jd import DraftItem, JdDraft, JdForm

MIN_QUOTE_WORDS = 3
MAX_TEXT = 200  # letters in one requirement or one line
MAX_LINES = 20  # in `not_checkable` and `unfair`

type Kind = Literal["MUST", "NICE"]

_WISH = re.compile(
    r"\b(?:a (?:big |huge |strong )?plus|preferred|preferably|bonus|(?:good|nice)[- ]to[- ]have"
    r"|not mandatory|optional|ideally)\b",
    re.I,
)
_NEED = re.compile(r"\b(?:must|required|mandatory|essential|need)\b", re.I)
_ONE_OF = re.compile(r"\b(?:(?:at least |any )?one of|any of|such as|like)\b|\be\.g\.", re.I)
_ALTERNATIVE = re.compile(r"\bor\b|/", re.I)
_JOINS = re.compile(r"[\s,/&()]*(?:\b(?:or|and)\b)?[\s,/&()]*", re.I)


@dataclass(frozen=True)
class ItemsDraft:
    items: tuple[ChecklistItem, ...] = ()
    not_checkable: tuple[str, ...] = ()
    unfair: tuple[str, ...] = ()
    notes: tuple[str, ...] = ()


def problem_with(draft: JdDraft, form: JdForm) -> str | None:
    """Sent back to the model once, for its one repair. A few bad quotes are only dropped."""
    good = sum(_find_source(item, form) is not None for item in draft.items)
    if draft.items and good * 2 >= len(draft.items):
        return None
    if not draft.items:
        return "items is empty. List what the text asks for."
    return "Most quotes are not exact copies of the input. Copy each quote word for word."


def tidy(draft: JdDraft, form: JdForm, skills: SkillList) -> ItemsDraft:
    """What the prompt asks for, made certain."""
    kept: list[ChecklistItem] = []
    unfair = [line for line in draft.unfair if line.strip()]
    not_checkable: list[str] = []
    for line in draft.not_checkable:
        (unfair if is_unfair(line) else not_checkable).append(line)
    dropped = 0
    for item in draft.items:
        if is_unfair(item.text):
            unfair.append(item.text)
            continue
        source = _find_source(item, form)
        if source is None or not item.text.strip() or len(item.text) > MAX_TEXT:
            dropped += 1
            continue
        kept.append(_to_item(item, *source, form, skills))

    # The rules' box is never sent to AI, but the officer must hear about it too.
    unfair.extend(unfair_sentences(form.eligibility))
    notes = (
        [f"{dropped} drafted requirements were not in the JD and were left out"] if dropped else []
    )
    items, too_many = _limit(_merge(kept))
    return ItemsDraft(items, _lines(not_checkable), _lines(unfair), (*notes, *too_many))


def draft_from_skills(form: JdForm, skills: SkillList) -> ItemsDraft:
    """Without AI: one item for each skill the JD names. It can't see anything else."""
    found: list[ChecklistItem] = []
    boxes: tuple[tuple[Kind, str], ...] = (
        ("MUST", form.looking_for),
        ("NICE", form.good_to_have),
        ("NICE", form.role_overview),
    )
    for kind, text in boxes:
        for sentence in split_sentences(text):
            wanted: Kind = "NICE" if _WISH.search(sentence) else kind
            found.extend(_items_in(sentence, wanted, skills))
    items, too_many = _limit(_merge(found))
    unfair = unfair_sentences("\n".join((form.matching_text, form.eligibility)))
    return ItemsDraft(items, (), _lines(unfair), too_many)


def _find_source(item: DraftItem, form: JdForm) -> tuple[str, bool] | None:
    """The quote as the JD writes it, and whether it stands only among the duties."""
    if len(item.quote.split()) < MIN_QUOTE_WORDS and not any(
        _names(item.quote, skill) for skill in item.skills
    ):
        return None  # "a" or "the" is an exact copy too, but proves nothing
    for text in (form.looking_for, form.good_to_have):
        if (quote := find_quote(item.quote, text)) and _names(text, quote):
            return quote, False
    quote = find_quote(item.quote, form.role_overview)
    return (quote, True) if quote and _names(form.role_overview, quote) else None


def _to_item(
    item: DraftItem, quote: str, is_duty: bool, form: JdForm, skills: SkillList
) -> ChecklistItem:
    is_wish = bool(_WISH.search(quote)) and not _NEED.search(quote)
    kind: Kind = "MUST" if item.kind == "must" and not is_duty and not is_wish else "NICE"
    in_jd = {found.name for found in skills.find(form.matching_text, is_list=True)}
    names: list[str] = []
    has_unknown = False
    for written in item.skills:
        name = skills.standard_name(written)
        if name is None:
            has_unknown = has_unknown or _names(form.matching_text, written)
        elif name in in_jd:  # a skill the JD never names is an invention
            names.append(name)
    names = list(dict.fromkeys(names))
    # Name matching would miss a skill that isn't on our list, so AI reads those.
    is_named = item.check == "NAMED_SKILL" and bool(names) and not has_unknown
    return ChecklistItem(
        id="new",
        kind=kind,
        core=item.core and kind == "MUST",
        text=" ".join(item.text.split()),
        skills=tuple(names),
        any_of=item.any_of and len(names) > 1,
        jd_quote=" ".join(quote.split()),
        check="NAMED_SKILL" if is_named else "NEEDS_READING",
    )


def _merge(items: Iterable[ChecklistItem]) -> list[ChecklistItem]:
    """One item for each requirement. The stronger kind wins, because the JD said it once."""
    merged: dict[object, ChecklistItem] = {}
    for item in items:
        # Two items with the same skills are the same only when the name is all they ask for.
        key: object = item.text.casefold().strip(" .")
        if item.check == "NAMED_SKILL":
            key = (frozenset(item.skills), item.any_of)
        first = merged.get(key)
        if first is None:
            merged[key] = item
        elif first.kind == "NICE" and item.kind == "MUST":
            merged[key] = item
        elif item.core and not first.core:
            merged[key] = first.model_copy(update={"core": True})
    return list(merged.values())


def _limit(items: Sequence[ChecklistItem]) -> tuple[tuple[ChecklistItem, ...], tuple[str, ...]]:
    """At most 12 items and 3 core. The least important ones go first."""
    core_left = MAX_CORE
    limited: list[ChecklistItem] = []
    for item in items:
        is_core = item.core and core_left > 0
        core_left -= is_core
        limited.append(item.model_copy(update={"core": is_core}))
    # Sorting keeps the JD's order among equals.
    ranked = sorted(limited, key=lambda item: (not item.core, item.kind == "NICE"))
    kept = tuple(
        item.model_copy(update={"id": f"i{number}"})
        for number, item in enumerate(ranked[:MAX_ITEMS], start=1)
    )
    left_out = [item.text for item in ranked[MAX_ITEMS:]]
    notes = (f"Only {MAX_ITEMS} requirements fit. Left out: {'; '.join(left_out)}",)
    return kept, notes if left_out else ()


def _items_in(sentence: str, kind: Kind, skills: SkillList) -> Iterable[ChecklistItem]:
    for group in _groups(sentence, skills.find(sentence)):
        names = tuple(dict.fromkeys(found.name for found in group))
        between = sentence[group[0].start : group[-1].end]
        lead = sentence[: group[0].start]
        any_of = len(names) > 1 and bool(_ALTERNATIVE.search(between) or _ONE_OF.search(lead))
        for part in [names] if any_of else [(name,) for name in names]:
            labels = [skills.by_name[name].label for name in part]
            yield ChecklistItem(
                id="new",
                kind=kind,
                text=" or ".join(labels),
                skills=part,
                any_of=any_of,
                jd_quote=sentence,
                check="NAMED_SKILL",
            )


def _groups(sentence: str, found: Sequence[FoundSkill]) -> list[list[FoundSkill]]:
    """Skills with only commas, "or" and "and" between them belong together."""
    if not found:
        return []
    groups = [[found[0]]]
    for before, after in pairwise(found):
        if _JOINS.fullmatch(sentence[before.end : after.start]):
            groups[-1].append(after)
        else:
            groups.append([after])
    return groups


def _names(text: str, written: str) -> bool:
    """Whether whole words of the text are `written`: "Go" isn't in "Google"."""
    pattern = r"\s+".join(re.escape(part) for part in written.split())
    return bool(pattern) and bool(re.search(rf"(?<!\w){pattern}(?!\w)", text, re.I))


def _lines(lines: Iterable[str]) -> tuple[str, ...]:
    short = (" ".join(line.split())[:MAX_TEXT] for line in lines)
    return tuple(dict.fromkeys(line for line in short if line))[:MAX_LINES]

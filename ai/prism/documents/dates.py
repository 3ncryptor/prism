"""Months worked, from the dates written in an entry. Spec: buildPlan.md section 11.3."""

import re
from datetime import date

_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?"
_POINT = rf"(?:{_MONTH}\s*,?\s*'?\d{{2,4}}|\d{{1,2}}/\d{{4}}|\d{{4}})"
_NOW = r"present|current|now|ongoing|till date|today"
RANGE = re.compile(
    rf"\b(?P<start>{_POINT}|{_MONTH})\s*(?:-|–|—|to|until)\s*(?P<end>{_POINT}|{_NOW})\b", re.I
)
ENDS_WITH_DATE = re.compile(rf"\b(?:{_MONTH}\s*,?\s*)?(?:19|20)\d{{2}}\s*$", re.I)
_CLOSING = re.compile(r"[\s).,\]]+$")

MAX_MONTHS = 120


def has_end_date(text: str) -> bool:
    """A title row: "Canteen Orders  Jan 2027 - Mar 2027", or with the dates in brackets."""
    text = _CLOSING.sub("", text)
    ranges = list(RANGE.finditer(text))
    return bool(ENDS_WITH_DATE.search(text) or (ranges and ranges[-1].end() == len(text)))


def months_worked(text: str, today: date) -> int | None:
    """Both months count, so January to March is 3. None if there is no range or it's impossible."""
    found = RANGE.search(text)
    if not found:
        return None
    end = _point(found["end"], today, is_end=True)
    start = _point(found["start"], today, is_end=False)
    if end is None:
        return None
    if start is None:  # "May - July 2024": the year is written once
        month = _month(found["start"])
        start = (end[0], month) if month else None
    if start is None:
        return None
    months = (end[0] - start[0]) * 12 + end[1] - start[1] + 1
    if found["start"].isdigit() and found["end"].isdigit():
        months = max(1, (end[0] - start[0]) * 12)  # "2023 - 2024" could be a few months, up to 24
    return months if 0 < months <= MAX_MONTHS else None


def _point(text: str, today: date, is_end: bool) -> tuple[int, int] | None:
    if re.fullmatch(_NOW, text, re.I):
        return today.year, today.month
    year = re.search(r"\d{4}$|'?\d{2}$", text)
    if not year:
        return None
    number = int(year.group().lstrip("'"))
    full_year = number if number > 99 else 2000 + number
    if slash := re.match(r"(\d{1,2})/", text):
        return (full_year, int(slash[1])) if 1 <= int(slash[1]) <= 12 else None
    return full_year, _month(text) or (today.month if is_end and full_year == today.year else 1)


def _month(text: str) -> int | None:
    start = text[:3].lower()
    return _MONTHS.index(start) + 1 if start in _MONTHS else None

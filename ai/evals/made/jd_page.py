"""A job description on the college form: a two-column table with 19 fixed labels, as HTML."""

from html import escape

# What companies write in a box they have nothing for. It counts as empty.
FILLER = ("NA", "Unknown", "Must-have skills.", "Good-to-have skills.", "-")

_STYLE = (
    "<style>body{font:10.5pt Arial;margin:40px}h1{font-size:15pt;text-align:center}"
    "table{border-collapse:collapse;width:100%}td{border:1px solid #444;padding:6px 8px;"
    "vertical-align:top}td.label{width:28%;font-weight:bold}ul{margin:0;padding-left:16px}</style>"
)


def jd_html(form: dict[str, str], style: str = "plain") -> str:
    """Styles copy what real forms look like.

    plain: one line under another. bullets: long boxes are bullet lists. split: a long box
    continues in a second row without a label. nested: the selection process is a small table.
    large: big letters, so the form runs over two pages.
    """
    rows = "".join(_row(label, value, style) for label, value in form.items())
    size = "<style>body{font-size:17pt}td{padding:12px}</style>" if style == "large" else ""
    return (
        f"<!doctype html><meta charset=utf-8>{_STYLE}{size}<h1>Job Description Form</h1>"
        f"<table>{rows}</table>"
    )


def expected_fields(form: dict[str, str]) -> dict[str, str]:
    return {label: "" if value in FILLER else value for label, value in form.items()}


def _row(label: str, value: str, style: str) -> str:
    lines = value.split("\n")
    if style == "split" and len(lines) > 2:
        half = len(lines) // 2
        return _cells(label, _lines(lines[:half])) + _cells("", _lines(lines[half:]))
    if style == "nested" and label == "Selection Process":
        cells = "".join(f"<td>{escape(step.strip())}" for step in value.split(","))
        return _cells(label, f"<table><tr>{cells}</table>")
    if style in ("bullets", "large") and len(lines) > 1:
        return _cells(label, f"<ul>{''.join(f'<li>{escape(line)}</li>' for line in lines)}</ul>")
    return _cells(label, _lines(lines))


def _lines(lines: list[str]) -> str:
    return "".join(f"<div>{escape(line)}</div>" for line in lines)


def _cells(label: str, value: str) -> str:
    return f"<tr><td class=label>{escape(label)}</td><td>{value}</td></tr>"

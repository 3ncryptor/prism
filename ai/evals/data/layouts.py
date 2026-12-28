"""A made-up resume in six page layouts, as HTML. Printed by scripts/html-to-pdf.mjs."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from html import escape

LAYOUTS = ("single", "two-column", "table", "latex", "long", "sparse")


@dataclass(frozen=True)
class Item:
    title: str
    detail: str  # tools or role
    dates: str
    points: tuple[str, ...]


@dataclass(frozen=True)
class Resume:
    name: str
    email: str
    phone: str
    link: str
    address: str
    college: str
    summary: str
    skills: tuple[str, ...]  # "Languages: Python, SQL"
    projects: tuple[Item, ...]
    jobs: tuple[Item, ...] = ()
    clubs: tuple[Item, ...] = ()
    achievements: tuple[str, ...] = ()
    certificates: tuple[str, ...] = ()
    education: str = "B.Tech, CGPA 8.1, 2024 - 2028"

    @property
    def work(self) -> tuple[tuple[str, tuple[Item, ...]], ...]:
        return (("PROJECT", self.projects), ("JOB", self.jobs), ("CLUB", self.clubs))


@dataclass(frozen=True)
class Look:
    """Small differences between resumes that share a layout."""

    headings: Mapping[str, str] = field(default_factory=dict)  # "Projects" to "Things I Built"
    order: tuple[str, ...] = ()  # sections that come first; the rest keep the usual order
    bullet: str = "disc"  # CSS list-style-type


_STYLES = {
    "single": "body{font:10.5pt Arial;margin:42px}h1{font-size:20pt;margin:0}"
    "h2{font-size:12pt;border-bottom:1px solid #333;margin:12px 0 4px}",
    "two-column": "body{font:9.5pt Arial;margin:36px}h1{font-size:20pt;margin:0}"
    "h2{font-size:11pt;color:#234;margin:10px 0 3px}"
    ".page{display:grid;grid-template-columns:33% 1fr;gap:26px}",
    "table": "body{font:10pt Verdana;margin:36px}h1{font-size:16pt}td{vertical-align:top;"
    "padding:5px 8px;border:1px solid #999}td:first-child{width:22%;font-weight:bold}",
    "latex": "body{font:10.5pt 'Times New Roman';margin:40px 50px}h1{text-align:center;"
    "font-size:21pt;font-weight:normal;margin:0}.contact{text-align:center}"
    "h2{font-size:12pt;font-weight:normal;font-variant:small-caps;border-bottom:.6px solid;"
    "margin:10px 0 3px}",
    "long": "body{font:12pt Georgia;margin:60px;line-height:1.6}h1{font-size:22pt}"
    "h2{font-size:14pt;text-transform:uppercase;margin-top:26px}",
    "sparse": "body{font:11pt Arial;margin:70px}h1,h2{font-size:11pt;font-weight:normal;"
    "margin:14px 0 2px}ul{list-style:none;padding:0;margin:0}",
}
_COMMON = "ul{margin:2px 0;padding-left:18px}.row{display:flex;justify-content:space-between}"


def to_html(resume: Resume, layout: str, look: Look | None = None, extra: str = "") -> str:
    """`extra` is raw HTML put after the last section, for the attack resumes."""
    look = look or Look()
    marks = f"ul{{list-style-type:{look.bullet}}}" if look.bullet != "disc" else ""
    style = f"<style>{_COMMON}{_STYLES[layout]}{marks}</style>"
    bold = "span" if layout == "sparse" else "b"
    contact = " | ".join((resume.email, resume.phone, resume.link))
    head = (
        f"<h1>{escape(resume.name)}</h1><div class=contact>{escape(contact)}</div>"
        f"<div class=contact>{escape(resume.address)}</div>"
    )
    education = f"<div>{escape(resume.college)}</div><div>{escape(resume.education)}</div>"
    skills = "".join(f"<div>{escape(line)}</div>" for line in resume.skills)
    blocks = {
        "Summary": f"<div>{escape(resume.summary)}</div>" if resume.summary else "",
        "Education": education,
        "Technical Skills": skills,
        "Projects": _items(resume.projects, bold),
        "Experience": _items(resume.jobs, bold),
        "Positions of Responsibility": _items(resume.clubs, bold),
        "Certificates": _bullets(resume.certificates),
        "Achievements": _bullets(resume.achievements),
    }
    ordered = sorted(blocks, key=lambda name: look.order.index(name) if name in look.order else 99)
    filled = {name: blocks[name] for name in ordered if blocks[name]}
    body = _body(filled, layout, look.headings)
    return f"<!doctype html><meta charset=utf-8>{style}{head}{body}{extra}"


def _body(blocks: dict[str, str], layout: str, headings: Mapping[str, str]) -> str:
    if layout == "table":
        rows = "".join(
            f"<tr><td>{escape(headings.get(title, title))}<td>{html}"
            for title, html in blocks.items()
        )
        return f"<table cellspacing=0>{rows}</table>"
    parts = {
        title: f"<h2>{escape(headings.get(title, title))}</h2>{html}"
        for title, html in blocks.items()
    }
    if layout != "two-column":
        return "".join(parts.values())
    side = ("Summary", "Education", "Technical Skills", "Certificates", "Achievements")
    left = "".join(html for title, html in parts.items() if title in side)
    right = "".join(html for title, html in parts.items() if title not in side)
    return f"<div class=page><div>{left}</div><div>{right}</div></div>"


def _items(items: tuple[Item, ...], bold: str) -> str:
    return "".join(
        f"<div class=row><{bold}>{escape(item.title)}</{bold}><span>{escape(item.dates)}</span>"
        f"</div><div>{escape(item.detail)}</div>{_bullets(item.points)}"
        for item in items
    )


def _bullets(points: tuple[str, ...]) -> str:
    return f"<ul>{''.join(f'<li>{escape(point)}</li>' for point in points)}</ul>" if points else ""

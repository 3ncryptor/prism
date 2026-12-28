"""Find personal details in text: email, phone, link and the student's name.

Shared by redaction, which removes them, and by the gateway, which refuses to send them.
"""

import re
import unicodedata
from collections.abc import Iterable

# Repeats have a limit, or one very long word in a resume would take minutes to check.
EMAIL = re.compile(
    r"[^\s@<>()\[\],;:\"]{1,64}@(?:[\w-]+\.)+[^\W\d_]{2,}"
    # Written to fool a scanner: "asha (at) example (dot) org"
    r"|[\w.+-]{1,64}\s{0,3}(?:\(at\)|\[at\]|\sat\s)\s{0,3}[\w-]{1,64}\s{0,3}(?:\(dot\)|\[dot\]|\sdot\s)\s{0,3}[a-z]{2,}",
    re.IGNORECASE,
)
PHONE = re.compile(
    r"(?<![\w.])(?:"
    r"(?:\+?91[\s.-]*|0)?[6-9]\d{4}[\s.-]?\d{5}"  # Indian mobile
    r"|(?:\+?\d{1,3}[\s.-]*)?\(?\d{3,4}\)?[\s.-]\d{3}[\s.-]\d{3,4}"  # 987-654-3210
    r"|\+\d(?:[\s.-]*\d){8,14}"  # any number with a country code
    r"|0\d{2,4}[\s.-]\d{6,8}"  # landline
    r")(?!\d)"
)
ADDRESS = re.compile(r"\b[a-z][a-z0-9+.-]{0,20}://\S|\bmailto:|\bwww\.\w", re.IGNORECASE)
MAIL_SCHEME = re.compile(r"\bmailto:", re.IGNORECASE)
# Endings are matched in small letters, or all capitals, so "database. In" and "B.Tech" are not
# links.
DOMAIN = re.compile(
    r"(?<![\w@.-])(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+"
    r"(?:com|org|net|in|io|ai|dev|me|app|co|edu|tech|xyz|site|online|page|info|live|link|bio"
    r"|COM|ORG|NET|IO|AI|DEV|EDU)(?![\w-])"
)
# Technology names that look like addresses.
NOT_DOMAINS = {
    *("asp.net", "ado.net", "ml.net", "vb.net", "socket.io", "draw.io", "fast.ai"),
    *("fly.io", "crates.io", "web.dev"),
    *("b.tech", "m.tech"),
}
MIN_NAME_PART = 4
MIN_JOINED_NAME = 8


def normalise(text: str) -> str:
    """Undo tricks that hide a detail: wide letters, invisible characters, other digits."""
    plain = []
    for char in unicodedata.normalize("NFKC", text):
        if unicodedata.category(char) == "Cf":
            continue
        plain.append(str(unicodedata.decimal(char)) if char.isdecimal() else char)
    return "".join(plain)


def hide_details(text: str) -> str:
    """Replaces every email, phone and link this file can find, on one line of text."""
    text = MAIL_SCHEME.sub("", normalise(text))
    text = PHONE.sub("[PHONE]", EMAIL.sub("[EMAIL]", text))
    return DOMAIN.sub(
        lambda found: found.group() if found.group().lower() in NOT_DOMAINS else "[LINK]", text
    )


def has_link(text: str) -> bool:
    if ADDRESS.search(text):
        return True
    return any(found.group().lower() not in NOT_DOMAINS for found in DOMAIN.finditer(text))


def has_name(text: str, name: str) -> bool:
    """First and last name together in either order, or one part of 4 letters or more.

    A short part alone ("Dev") is not enough: it would stop every resume that says "dev server".
    """
    parts = [part for part in re.split(r"[\s.,'_-]+", normalise(name)) if part]
    if not parts:
        return False
    if len(parts) > 1 and _has_full_name(text, parts[0], parts[-1]):
        return True
    alone = parts if len(parts) == 1 else [part for part in parts if len(part) >= MIN_NAME_PART]
    return any(_has_part(text, part, any_case=len(parts) == 1) for part in alone)


def _has_full_name(text: str, first: str, last: str) -> bool:
    gap = r"[\W_]{0,3}" if len(first + last) >= MIN_JOINED_NAME else r"[\W_]{1,3}"
    a, b = re.escape(first), re.escape(last)
    pattern = rf"(?<![^\W\d_])(?:{a}{gap}{b}|{b}{gap}{a})(?![^\W\d_])"
    return re.search(pattern, text, re.IGNORECASE) is not None


def _has_part(text: str, part: str, *, any_case: bool) -> bool:
    found = re.finditer(rf"(?<![^\W\d_]){re.escape(part)}(?![^\W\d_])", text, re.IGNORECASE)
    # A name written in small letters is more often an ordinary word ("rose", "ruby").
    return any(any_case or not match.group().islower() for match in found)


def find_details(text: str, names: Iterable[str]) -> list[str]:
    """The kinds of detail found, never the detail itself."""
    plain = normalise(text)
    checks = {
        "email": EMAIL.search(plain) is not None,
        "phone": PHONE.search(plain) is not None,
        "link": has_link(plain),
        "name": any(has_name(plain, name) for name in names),
    }
    return [kind for kind, found in checks.items() if found]

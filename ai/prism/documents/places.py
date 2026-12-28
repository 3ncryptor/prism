"""Colleges, schools and postal addresses: how they are written, and what may have been missed.

`COLLEGE` and `ADDRESS` are precise, because what they match is cut out of the student's own work.
`college_left` and `address_left` are loose, because they only decide if text may be sent out.
"""

import re

_WORD = r"[A-Z][\w.&'’-]*"


def _any(*words: str) -> str:
    """Each word as in a name, or all in capitals: "College", "COLLEGE"."""
    return "(?:" + "|".join(f"{word}|{word.upper()}" for word in words) + ")"


# Words that often start a line, but never a name: "Built Larkfield College portal".
_NOT_A_NAME = (
    r"(?!(?:[A-Z][a-z]+(?:ted|ned|red|ked|ded|ped|ged|sed|zed|ved|ing)|Built|Made|Led|Won|Ran|Wrote"
    r"|The|An?|My|Our|This|Every|Each|Any|At|In|On|Of|For|From|To|By|With|Student|Inter|First"
    r"|THE|MY|OUR|AT|IN|FOR|FROM|INTER)(?!['’\w]))"
)
_NEXT_WORD = rf"(?:{_WORD}(?:\s+(?:and|&|AND))?\s+)"
_NAME = rf"(?:{_NOT_A_NAME}{_NEXT_WORD}{_NEXT_WORD}{{0,6}})"
_PLACE_OF_STUDY = _any(
    *("University", "College", "Institute", "Institution", "Polytechnic", "Vidyapeeth"),
    *("Vidyapith", "Vidyalaya", "Mahavidyalaya", "Vishwavidyalaya", "Gurukul"),
)
_FIELD = _any(
    *("Engineering", "Engg", "Technology", "Technological", "Science", "Sciences", "Computer"),
    *("Computing", "Information", "Management", "Business", "Design", "Architecture", "Planning"),
    *("Law", "Commerce", "Economics", "Arts", "Medical", "Medicine", "Pharmacy", "Higher"),
    *("Applied", "Advanced", "Mathematics", "Communication", "Media", "Social"),
)
_KIND_OF_SCHOOL = _any(
    *("Public", "High", "Higher", "Senior", "Secondary", "Convent", "International", "Model"),
    *("Central", "Grammar", "Matriculation", "Residential", "Boarding"),
)
_OF = _any("of", "for", "and") + "|&"
_DEGREE = r"(?:(?:B|M|Ph)\.|[BM](?:Tech|Sc|CA|BA|Com|E|S)\b|Bachelor|Master|Diploma|Class)"
_REST = rf"\s+(?!{_DEGREE}){_WORD}"
_MORE = rf"(?:,?\s+(?:{_OF})(?:{_REST}){{1,4}}){{0,4}}"  # "of Science and Technology"
_CITY = rf"(?:,{_REST}(?:{_REST})?(?=\s*(?:$|[,|(;\d–-]|\.(?!\w)|{_DEGREE})))?"

COLLEGE = re.compile(
    rf"\b(?:{_NAME}{_PLACE_OF_STUDY}\b{_MORE}{_CITY}"
    rf"|{_PLACE_OF_STUDY}\s+{_any('of')}\s+{_WORD}{_MORE}(?:{_REST}){{0,2}}{_CITY}"
    rf"|{_NAME}?{_any('School', 'Academy', 'Faculty', 'Department')}\s+{_any('of')}"
    rf"\s+{_FIELD}\b(?:{_REST}){{0,2}}{_MORE}{_CITY}"
    rf"|{_NAME}{_any('School')}\s+{_any('of')}\s*$"  # the rest is on the next line
    rf"|{_NAME}{_KIND_OF_SCHOOL}\s+{_any('School')}\b(?!\s+[A-Z][a-z]){_CITY}"
    r"|(?:I?IIT|IISER|IISc|(?:MN|SV|V|M|MA)?NIT|BITS|VIT|DTU|NSUT|IGDTUW|COEP|VJTI|KIIT|JNTU)"
    r"(?:[\s,-]+[A-Z][a-z]+)?\b)",
    re.MULTILINE,
)

_NOT_A_PLACE = r"(?!(?:Rs|INR|USD|Rank|Score|Top|Over|About)\b)"
_PIN = r"(?!\d{3}\s?000\b)[1-9]\d{2}\s?\d{3}\b"
_NEXT = rf"(?:[\s,–-]+(?:{_WORD}(?:\s\d{{1,3}}(?=,))?|{_PIN})){{0,10}}"  # "Sector 9, Mohali"
ADDRESS = re.compile(
    # "Flat 3, Rose Apartments", "H.No. 12-4/7, Gandhi Nagar"
    r"\b(?:Flat|Plot|House|Door|H\.?\s?No|D\.?\s?No)\.?\s*(?:No\.?)?\s*[-#:]?\s*[\dA-Z][\w/-]*,"
    rf"{_NEXT}"
    # "14 Lake View Road", "B-204, Shanti Nagar", but not "2027 Street Food Map"
    r"|(?<![\w.])(?:[A-Z]-?)?(?!(?:19|20)\d\d\b)\d[\w/-]*,?\s+"
    rf"(?:{_WORD}\s+){{1,4}}"
    r"(?:Road|Rd|Street|Lane|Marg|Nagar|Colony|Apartments?|Enclave|Vihar|Avenue|Layout|Residency)"
    rf"\b\.?{_NEXT}"
    # "Indore, Madhya Pradesh - 452 001"
    rf"|(?:{_NOT_A_PLACE}{_WORD}[\s,–-]+){{1,6}}{_PIN}(?!\s+[a-z]){_NEXT}"
)

_COLLEGE_WORDS = re.compile(
    r"\b(?:institut\w+|colleges?|universit\w+|schools?|academy|faculty)\s+(?:of|for)\s+(?:\w+\s+)?"
    r"(?:engineering|engg|tech|scien|management|business|design|arts\b|commerce|medic|pharmac|law\b"
    r"|architect|comput|information|higher)"
    r"|\b\w*vidya(?:laya|peeth|pith)\b",
    re.I,
)
_ADDRESS_WORDS = re.compile(
    r"\b(?:flat|plot|house|door|h\.\s?no)\.?\s*(?:no\.?)?\s*[-#:]?\s*\d[\w/-]*,", re.I
)


# Any name before the word, whatever the removal thinks of it.
_NAMED_COLLEGE = re.compile(
    r"\b(?!(?:The|My|Our|This|Every|Each|Any|At|In|On|Of|For|From|To|By|With|Inter)\s)"
    rf"[A-Z][\w.'’-]*\s+{_any('University', 'College', 'Institute', 'Polytechnic')}\b"
)


def college_left(text: str) -> bool:
    """Also in small letters, and across the end of a line."""
    joined = " ".join(text.split())
    checks = (COLLEGE.search(text), _COLLEGE_WORDS.search(joined), _NAMED_COLLEGE.search(text))
    return any(checks)


def address_left(text: str) -> bool:
    joined = " ".join(text.split())
    return bool(ADDRESS.search(text) or ADDRESS.search(joined) or _ADDRESS_WORDS.search(joined))

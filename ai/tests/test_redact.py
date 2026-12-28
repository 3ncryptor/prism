import pytest

from prism.documents.redact import details_left, redact

NAME = "Dev Kumar Malhotra"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Dev Malhotra | dev.m@example.com", "[NAME] | [EMAIL]"),
        ("DEV KUMAR MALHOTRA", "[NAME]"),
        ("Call +91 98765 43210 or (020) 2555-0199", "Call [PHONE] or [PHONE]"),
        ("github.com/devm, linkedin.com/in/devm", "[LINK], [LINK]"),
        ("Live at https://orders.example.app/x?y=1", "Live at [LINK]"),
        ("Code: devm.dev/orders", "Code: [LINK]"),
        ("Northfield Institute of Technology, Pune", "[COLLEGE]"),
        ("B.Tech from IIT Bombay, 2028", "B.Tech from [COLLEGE], 2028"),
        ("Date of Birth: 1 Jan 2005", "[PRIVATE]"),
        ("Gender: Male", "[PRIVATE]"),
        ("Portfolio: devbuilds.dev", "Portfolio: [LINK]"),
        ("mailto:dev.m@example.com", "[EMAIL]"),
        ("dev.m (at) example (dot) com", "[EMAIL]"),
        ("Call ９８７６５ ４３２１０", "Call [PHONE]"),
    ],
)
def test_personal_details_are_replaced(text: str, expected: str) -> None:
    assert redact(text, NAME) == expected
    assert details_left(expected, NAME) == frozenset()


@pytest.mark.parametrize(
    "text",
    [
        "Ran a dev server with Node.js and Next.js",
        "Cut load time from 14.5 s to 6.2 s for 10,000 users",
        "Jan 2025 - Mar 2025, version 3.12.1",
        "Improved accuracy from 0.8123 to 0.9345",
        "Used socket.io and fly.io",
        "Categories: food, drinks",
    ],
)
def test_work_is_left_alone(text: str) -> None:
    assert redact(text, NAME) == text


def test_other_names_for_the_college_are_replaced() -> None:
    assert redact("Student at nfit", NAME, ["NFIT"]) == "Student at [COLLEGE]"


def test_the_check_reports_what_is_still_there() -> None:
    text = "Dev, dev@example.com, 9876543210, github.com/dev, IIT Delhi"
    assert details_left(text, NAME) == {"NAME", "EMAIL", "PHONE", "LINK", "COLLEGE"}

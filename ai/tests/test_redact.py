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
        ("Larkfield School of Engineering, Indore", "[COLLEGE]"),
        ("LARKFIELD SCHOOL OF ENGINEERING, INDORE", "[COLLEGE]"),
        ("St. Mildred's Senior Secondary School, 2024", "[COLLEGE], 2024"),
        ("Dr. B. R. Fennimore National Institute of Technology", "[COLLEGE]"),
        ("Larkfield Institute of Engineering & Technology | 2028", "[COLLEGE] | 2028"),
        ("Pandit Oakes Mahavidyalaya", "[COLLEGE]"),
        ("College of Engineering, Larkfield", "[COLLEGE]"),
        ("Larkfield Engineering College", "[COLLEGE]"),
        ("Larkfield Institute of Technology, Pune B.Tech, 2028", "[COLLEGE] B.Tech, 2028"),
        ("Larkfield Academy of Higher Education", "[COLLEGE]"),
        ("MNNIT Allahabad", "[COLLEGE]"),
        ("Built a portal for Larkfield College students", "Built a portal for [COLLEGE] students"),
        ("14 Lake View Road, Pune 411001", "[ADDRESS]"),
        ("Flat 3, Rose Apartments, Baner, Pune", "[ADDRESS]"),
        ("H.No. 12-4/7, Gandhi Nagar", "[ADDRESS]"),
        ("Plot 18, Sector 9, Mohali, Punjab 160062", "[ADDRESS]"),
        ("Indore, Madhya Pradesh - 452 001", "[ADDRESS]"),
        ("dev.m@example.com | 14 Lake View Road, Pune 411001", "[EMAIL] | [ADDRESS]"),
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
        "A high school project about rivers",
        "Driving School App",
        "College Bus Tracker",
        "College society",
        "Runner-up in the inter-college chess event",
        "Ran an institute wide survey in every college",
        "MIT License, unit tests, UNIT TESTING",
        "Served 100000 requests a day",
        "Mapped 12 road accident zones in Pune",
        "Block 3 of the course covered networks",
    ],
)
def test_work_is_left_alone(text: str) -> None:
    assert redact(text, NAME) == text


def test_other_names_for_the_college_are_replaced() -> None:
    assert redact("Student at nfit", NAME, ["NFIT"]) == "Student at [COLLEGE]"


def test_the_check_reports_what_is_still_there() -> None:
    text = "Dev, dev@example.com, 9876543210, github.com/dev, IIT Delhi"
    assert details_left(text, NAME) == {"NAME", "EMAIL", "PHONE", "LINK", "COLLEGE"}


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        # Written in ways the removal does not handle, so the check must be the one to notice.
        ("studied at larkfield institute of technology", "COLLEGE"),
        ("Larkfield Engg. College", "COLLEGE"),
        ("Larkfield School\nof Engineering", "COLLEGE"),
        ("14 Lake View\nPune 411001", "ADDRESS"),
        ("flat no 12, rose garden", "ADDRESS"),
    ],
)
def test_the_check_notices_what_removal_misses(text: str, kind: str) -> None:
    assert kind in details_left(text, NAME)


@pytest.mark.parametrize("degree", ["B.Tech in Civil", "BTech", "BSc Physics", "Bachelor of Arts"])
def test_a_city_between_college_and_degree_goes_with_the_college(degree: str) -> None:
    """In a narrow column the city wraps onto the line of the degree."""
    text = f"Northfield Institute of Technology, Pune {degree}, 2024 - 2028"
    assert redact(text, "Asha Verma") == f"[COLLEGE] {degree}, 2024 - 2028"

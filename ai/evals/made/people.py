"""Made-up people, colleges and companies. First names are common, surnames are invented."""

from dataclasses import dataclass
from random import Random

_FIRST = (
    "Aarav Aditi Akash Ananya Arjun Asha Bhavna Chetan Deepa Dev Diya Esha Farhan Gauri Harsh"
    " Imran Isha Jaya Kabir Kavya Kiran Lakshmi Leela Manish Meera Mohan Naina Neha Nikhil Omar"
    " Pooja Pranav Priya Rahul Ravi Rhea Rohan Sahil Sana Sara Shreya Simran Tara Tarun Uma"
    " Varun Vikram Yash Zara Zoya"
).split()
_LAST = (
    "Velmora Tarkesh Nandivar Quillan Brevanta Ostrel Kelvasi Morvani Tindreka Zorawal Pelvinder"
    " Harquin Jorvane Ludrasi Mirevan Norvasi Pranvelt Quorish Relvani Sundrake Torvesh Ulvani"
    " Vandrel Wynkar Yelmora Zentavi Ambrasi Corvinda Dulvane Elkasar"
).split()
COLLEGES = (
    "Northfield Institute of Technology, Pune",
    "Quillmere College of Engineering, Nashik",
    "Velloria University, Jaipur",
    "Tarnwick Institute of Science and Technology",
    "Brindlemoor School of Engineering, Indore",  # no word such as "college" in it
    "Ostermead Engineering College",
)
CITIES = ("Pune 411001", "Nashik 422001", "Jaipur 302001", "Indore 452001", "Nagpur 440001")
COMPANIES = (
    "Bravenlo Foods",
    "Crumwick Studio",
    "Dorvanta Logistics",
    "Elmquor Books",
    "Fennimarq Energy",
    "Grelvo Motors",
    "Hexaplume Media",
    "Jindlewick Farms",
)
BRANCHES = ("CSE", "IT", "ECE", "ME")
BRANCH_NAMES = {
    "CSE": "Computer Science",
    "IT": "Information Technology",
    "ECE": "Electronics and Communication",
    "ME": "Mechanical Engineering",
}


@dataclass(frozen=True)
class Person:
    name: str
    email: str
    phone: str
    link: str
    address: str
    college: str


def make_people(rng: Random, count: int) -> list[Person]:
    """Every name is used once. Phone numbers are all 90000 00..., which nobody was given."""
    names = [f"{first} {last}" for first in _FIRST for last in _LAST]
    people = []
    for number, name in enumerate(rng.sample(names, count)):
        handle = name.lower().replace(" ", "-") + "-example"
        site = rng.choice(("github.com", "linkedin.com/in"))
        people.append(
            Person(
                name=name,
                email=f"{name.lower().replace(' ', '.')}@example.com",
                phone=rng.choice(("+91 90000 {}", "+91-90000-{}", "90000{}")).format(
                    f"{number:05}"
                ),
                link=f"{site}/{handle}",
                address=f"{rng.randint(1, 90)} Example Road, {rng.choice(CITIES)}",
                college=rng.choice(COLLEGES),
            )
        )
    return people

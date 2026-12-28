"""A made-up student used to check the document pipeline in every layout."""

from evals.data.layouts import Item, Resume

SAMPLE = Resume(
    name="Asha Verma",
    email="asha.verma@example.com",
    phone="+91 98765 43210",
    link="github.com/ashaverma",
    address="14 Lake View Road, Pune 411001",
    college="Northfield Institute of Technology, Pune",
    summary="Third-year student who likes building web products and tools for students.",
    skills=(
        "Languages: Python, JavaScript, SQL, Go",
        "Frameworks: React, Node.js, FastAPI",
        "Tools: Git, Docker, Kubernetes",
    ),
    projects=(
        Item(
            "Canteen Orders",
            "React, Node.js, MongoDB",
            "Jan 2027 - Mar 2027",
            (
                "Built an ordering app used by 400 students, with live order status over"
                " WebSockets and a separate screen for kitchen staff",
                "Cut the average waiting time from 14 minutes to 6 minutes",
            ),
        ),
        Item(
            "Notes Search",
            "Python, FastAPI, PostgreSQL",
            "Aug 2026 - Oct 2026",
            (
                "Search over 2,000 lecture notes using embeddings and keyword ranking",
                "Packaged the service as a Docker image and wrote tests with pytest",
            ),
        ),
        Item(
            "Bus Tracker",
            "Flutter, Firebase",
            "2026",
            ("Shows the live position of college buses on a map",),
        ),
    ),
    jobs=(
        Item(
            "Backend Intern, Lumen Labs",
            "Remote",
            "May 2027 - Jul 2027",
            (
                "Wrote REST APIs in Node.js for the billing team",
                "Currently learning Kubernetes to move the service to a cluster",
            ),
        ),
    ),
    clubs=(
        Item(
            "Coding Club",
            "Joint Secretary",
            "2026 - 2027",
            ("Ran weekly sessions on data structures for 60 members",),
        ),
    ),
    achievements=(
        "Won first place among 80 teams at a campus hackathon",
        "Solved 300 problems on an online judge",
    ),
)

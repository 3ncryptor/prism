"""Turns a test set into what the matching engine takes. Vectors are cached after the first run."""

from evals.datasets import Dataset, Part
from evals.vectors import cached_embed
from prism.engine.eligibility import StudentFacts
from prism.engine.match import Job, Resume, Student
from prism.retrieval.embed import Vectors
from prism.retrieval.match_vectors import embed_job, embed_resumes


def make_jobs(data: Dataset) -> dict[str, Job]:
    return {job_id: embed_job(c, cached_embed) for job_id, c in data.checklists.items()}


def make_students(data: Dataset) -> list[Student]:
    vectors = embed_resumes([part.text for part in data.parts.values()], cached_embed)
    by_student: dict[str, list[Resume]] = {}
    for (resume_id, part), rows in zip(data.parts.items(), vectors, strict=True):
        by_student.setdefault(part.student_id, []).append(to_resume(resume_id, part, *rows))
    return [
        Student(student_id, data.facts.get(student_id, StudentFacts()), tuple(resumes))
        for student_id, resumes in by_student.items()
    ]


def to_resume(resume_id: str, part: Part, pieces: Vectors, lines: Vectors) -> Resume:
    return Resume(
        resume_id, part.text, part.entries, pieces, lines, part.role, part.has_hidden_text
    )

"""The `skills.refresh` job: finds the skills again in every resume that was already read.

An officer added a skill or another way to write one. A run does this for itself with the list it
froze (store/run_inputs.py), so it never waits for this job. The student's own page and the
officer's skill filter read the stored skills, and those are put right here.

The web app adds the job with the key "skills:<version>".
"""

from pymongo import UpdateOne

from prism.documents.added_skills import with_skills_of
from prism.jobs.queue import JobRecord
from prism.jobs.runner import Step
from prism.store.database import get_database
from prism.store.run_inputs import read_entries_after
from prism.store.skills import read_added_skills

ENTRIES_PER_STEP = 500


def refresh_skills_step(job: JobRecord) -> Step:
    database = get_database()
    added = read_added_skills(database)
    if job.payload["version"] < added.version:
        return Step.finish()  # the list changed again, and that change has its own job
    entries = read_entries_after(database, job.progress.get("after", ""), ENTRIES_PER_STEP)
    if not entries:
        return Step.finish()
    older = {"$not": {"$gte": added.version}}  # also matches an entry without a version
    writes = [
        # Never an upsert: the resume may have been deleted since it was read.
        UpdateOne(
            {"_id": entry.id, "skillsVersion": older},
            {
                "$set": {
                    "skills": [skill.model_dump() for skill in entry.skills],
                    "skillsVersion": added.version,
                }
            },
        )
        for entry in (with_skills_of(entry, added) for entry in entries)
    ]
    database["proofItems"].bulk_write(writes, ordered=False)
    return Step.next("REFRESHING", {"after": entries[-1].id})

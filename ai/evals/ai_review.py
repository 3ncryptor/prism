"""Is the advice to students right, grounded and honest? Spec: buildPlan.md section 13.4.

Each made-up case has problems planted by hand and entries that are fine. We count planted
problems found, fine entries criticised, and answers that code had to refuse.
"""

import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from evals.recordings import recorded_gateway
from prism.gateway.errors import ModelBusy, ModelFailed
from prism.gateway.faults import CAN_RECOVER
from prism.gateway.prompt_files import load_prompt
from prism.gateway.service import Gateway
from prism.judge.read import ResumeToRead
from prism.judge.resume_review import Review, review_resume
from prism.models.proof import ProofItem

CASES = Path(__file__).parent / "data" / "review_cases.json"
WORKERS = 4
TRIES = 5


def add_command(commands: Any) -> None:  # noqa: ANN401 - argparse has no public type for it
    review = commands.add_parser("review-ai", help="advice to students, on planted problems")
    review.add_argument("--recording", default="review", help="where the AI's answers are saved")
    review.add_argument("--offline", action="store_true", help="only use saved answers")
    review.add_argument("--held-out", action="store_true", help="the cases we never tune on")
    review.add_argument("--show", action="store_true", help="print the advice itself")
    review.set_defaults(command=_run)


def check_review(gateway: Gateway, cases: list[dict[str, Any]]) -> dict[str, Any]:
    with ThreadPoolExecutor(WORKERS) as pool:
        reviews = list(pool.map(lambda case: _patiently(gateway, case), cases))
    rows = [_judge(case, review) for case, review in zip(cases, reviews, strict=True)]
    planted = sum(len(case["expect"]) for case in cases)
    fine = sum(len(case["fine"]) for case in cases)
    points = [point for review in reviews for point in review.points]
    return {
        "cases": len(cases),
        "planted": {"found": sum(row["found"] for row in rows), "of": planted},
        "fineEntriesCriticised": {"count": sum(row["criticised"] for row in rows), "of": fine},
        "messageRight": sum(row["messageRight"] for row in rows),
        "points": len(points),
        "pointsWithExample": sum(bool(point.example) for point in points),
        "rows": rows,
    }


def _judge(case: dict[str, Any], review: Review) -> dict[str, Any]:
    said = {(point.entry, point.kind) for point in review.points}
    found = sum(any((entry, kind) in said for kind in kinds) for entry, kinds in case["expect"])
    return {
        "id": case["id"],
        "found": found,
        "planted": len(case["expect"]),
        "criticised": sum(any(e == entry for e, _ in said) for entry in case["fine"]),
        "messageRight": review.message_to_reader == case.get("message", False),
        "said": sorted(f"{entry} {kind}" for entry, kind in said),
    }


def _patiently(gateway: Gateway, case: dict[str, Any]) -> Review:
    resume = ResumeToRead(case["id"], "Nobody Real", _entries(case), can_send_to_ai=True)
    failures = 0
    while True:
        try:
            return review_resume(gateway, resume, case["role"], load_prompt("resume_review.v1"))
        except ModelBusy as busy:
            time.sleep(max(0.5, (busy.retry_at - datetime.now(UTC)).total_seconds()))
        except ModelFailed as failed:
            failures += 1
            if failures == TRIES or failed.reason not in CAN_RECOVER:
                raise
            time.sleep(5)


def _entries(case: dict[str, Any]) -> tuple[ProofItem, ...]:
    return tuple(
        ProofItem(
            id=f"e{number}",
            item_key=str(number),
            student_id="s",
            resume_id=case["id"],
            resume_version_id="v",
            type=kind,
            title="",
            text=text,
        )
        for number, (kind, text) in enumerate(case["entries"], start=1)
    )


def _run(options: argparse.Namespace) -> None:
    gateway = recorded_gateway(options.recording, may_ask=not options.offline)
    cases = [
        case
        for case in json.loads(CASES.read_text())
        if case.get("heldOut", False) == options.held_out
    ]
    print(json.dumps(check_review(gateway, cases), indent=1))
    if options.show:
        for case in cases:
            print(f"\n== {case['id']}")
            print(_patiently(gateway, case).model_dump_json(indent=1))

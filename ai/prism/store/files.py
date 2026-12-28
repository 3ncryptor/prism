"""Read files the web app saved (lib/files/store.ts). Spec: buildPlan.md section 21."""

from dataclasses import dataclass, field
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from gridfs import GridFSBucket
from gridfs.errors import NoFile
from pymongo.database import Database

BUCKET = "files"


@dataclass(frozen=True)
class StoredFile:
    """Made only here, from what the web app saved. So `kind` can be trusted: the gateway sends a
    file to a model only when it is "JD". A test checks that no other module makes one."""

    id: str
    kind: str  # "JD" or "RESUME"
    data: bytes = field(repr=False)


def read_file(database: Database[dict[str, Any]], file_id: str) -> StoredFile | None:
    bucket = GridFSBucket(database, bucket_name=BUCKET)
    try:
        with bucket.open_download_stream(ObjectId(file_id)) as stream:
            kind = (stream.metadata or {}).get("kind", "")
            return StoredFile(id=file_id, kind=kind, data=stream.read())
    except (NoFile, InvalidId):
        return None

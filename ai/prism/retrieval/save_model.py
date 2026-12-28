"""Puts the embedding model into the deployed files, so no request has to download it.

Run while deploying: `python -m prism.retrieval.save_model`. Spec: buildPlan.md section 12.1.
"""

import shutil
import tempfile
from pathlib import Path

from fastembed import TextEmbedding

from prism.retrieval.embed import MODEL_FOLDER, MODEL_NAME


def save_model(folder: Path = MODEL_FOLDER) -> None:
    with tempfile.TemporaryDirectory() as cache:
        TextEmbedding(MODEL_NAME, cache_dir=cache)
        [model_file] = Path(cache).glob("**/snapshots/*/*.onnx")
        # The download folder is made of links. Copying them gives plain files.
        shutil.copytree(model_file.parent, folder, dirs_exist_ok=True)


if __name__ == "__main__":
    save_model()

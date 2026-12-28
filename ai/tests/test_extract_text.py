import pytest

from prism.documents.extract_text import UnreadablePdfError, extract_pages
from tests.pdf import make_pdf


def test_reads_the_text_of_a_pdf() -> None:
    assert extract_pages(make_pdf("Built order pages in React")) == ["Built order pages in React"]


def test_a_broken_file_is_reported_and_does_not_crash_the_caller() -> None:
    with pytest.raises(UnreadablePdfError):
        extract_pages(b"not a pdf")


def test_a_file_that_takes_too_long_is_stopped() -> None:
    with pytest.raises(UnreadablePdfError, match="too long"):
        extract_pages(make_pdf("slow"), timeout_seconds=0.01)

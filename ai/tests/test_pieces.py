from hypothesis import given
from hypothesis import strategies as st

from prism.jobs.read_resume import texts_to_embed
from prism.retrieval.pieces import MAX_TOKENS, cut
from prism.store.resumes import StoredItem
from tests.resumes import count_words


def test_short_text_is_one_piece() -> None:
    assert cut("Canteen app\nBuilt it in React", count_words) == ["Canteen app\nBuilt it in React"]


def test_long_text_is_cut_between_lines() -> None:
    assert cut("a b c\nd e\nf g h", count_words, limit=5) == ["a b c\nd e", "f g h"]


def test_line_that_is_too_long_is_cut_between_words() -> None:
    assert cut("a b c d e f g", count_words, limit=4) == ["a b c", "d e f g"]


@given(st.text(alphabet="ab \n", max_size=300), st.integers(1, 10))
def test_no_word_is_lost_and_no_piece_is_too_long(text: str, limit: int) -> None:
    pieces = cut(text, count_words, limit)
    assert " ".join(pieces).split() == text.split()
    assert all(0 < count_words(piece) <= limit for piece in pieces)


def test_each_piece_says_what_it_belongs_to() -> None:
    lines = "\n".join(f"line {n} of a long story" for n in range(200))
    item = StoredItem("i", "SKILL_LIST", "Tools", f"Tools and more\n{lines}")

    first, second, *_ = pieces = texts_to_embed(item, count_words)

    assert first.startswith("Skill list: Tools and more\nline 0")
    assert second.startswith("Skill list: Tools\nline ")
    assert all(count_words(piece) <= MAX_TOKENS for piece in pieces)

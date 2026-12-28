import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field

from prism.api.errors import ApiError, add_error_handlers


class Rules(BaseModel):
    cgpa: float = Field(le=10)


class Input(BaseModel):
    rules: Rules


@pytest.fixture
def client() -> TestClient:
    app = FastAPI()
    add_error_handlers(app)

    @app.post("/input")
    def read_input(body: Input) -> None: ...

    @app.get("/conflict")
    def conflict() -> None:
        raise ApiError(409, "CONFLICT", "Edited elsewhere")

    @app.get("/broken")
    def broken() -> None:
        raise ValueError("private resume text")

    return TestClient(app, raise_server_exceptions=False)


def test_bad_input_names_the_field_and_does_not_repeat_it(client: TestClient) -> None:
    response = client.post("/input", json={"rules": {"cgpa": 77}})

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "INVALID"
    assert list(error["fields"]) == ["rules.cgpa"]
    assert "77" not in response.text


def test_known_error_keeps_its_status_and_code(client: TestClient) -> None:
    response = client.get("/conflict")

    assert response.status_code == 409
    assert response.json() == {
        "ok": False,
        "error": {"code": "CONFLICT", "message": "Edited elsewhere"},
    }


@pytest.mark.parametrize(
    ("method", "path", "status", "code"),
    [("GET", "/nowhere", 404, "NOT_FOUND"), ("DELETE", "/input", 405, "NOT_ALLOWED")],
)
def test_framework_errors_use_the_same_shape(
    client: TestClient, method: str, path: str, status: int, code: str
) -> None:
    response = client.request(method, path)

    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_unexpected_error_hides_its_text(client: TestClient) -> None:
    response = client.get("/broken")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL"
    assert "resume" not in response.text

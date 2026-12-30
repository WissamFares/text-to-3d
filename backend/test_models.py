"""Run with: python -m pytest"""

import json

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import main
from models import pieces_checker

client = TestClient(main.app)


def make_box(**changes):
    """A correct box. Each test changes one thing to break it."""
    box = {
        "name": "test box",
        "shape": "box",
        "size": [1, 1, 1],
        "position": [0, 0, 0],
        "rotation": [0, 0, 0],
        "color": "#ff0000",
    }
    return {**box, **changes}


def test_suv_is_valid():
    response = client.get("/model")
    assert response.status_code == 200
    assert response.json() == json.loads(main.MODEL_FILE.read_text(encoding="utf-8"))


# This test runs once for every line in the list.
@pytest.mark.parametrize(
    "changes",
    [
        {"shape": "bxo"},
        {"size": [1, -1, 1]},
        {"size": [1, 0, 1]},
        {"size": [1, 1]},
        {"size": [1, 1, 1, 1]},
        {"shape": "cylinder", "size": [1, 1, 1]},
        {"size": [1000, 1, 1]},
        {"position": [0, 1000, 0]},
        {"rotation": [float("nan"), 0, 0]},
        {"color": "red"},
        {"color": "#ff00zz"},
    ],
)
def test_bad_piece_is_rejected(changes):
    with pytest.raises(ValidationError):
        pieces_checker.validate_python([make_box(**changes)])


def test_number_of_pieces():
    pieces_checker.validate_python([make_box()] * 200)  # the most we allow

    with pytest.raises(ValidationError):
        pieces_checker.validate_python([])
    with pytest.raises(ValidationError):
        pieces_checker.validate_python([make_box()] * 201)


@pytest.mark.parametrize(
    "changes, field",
    [
        ({"shape": "bxo"}, "shape"),
        ({"size": [1, -1, 1]}, "size"),
        ({"color": "red"}, "color"),
    ],
)
def test_error_says_which_piece_and_why(tmp_path, monkeypatch, changes, field):
    # Use a temporary file, so the real suv.json is never touched.
    bad_file = tmp_path / "bad.json"
    bad_file.write_text(json.dumps([make_box(), make_box(name="bad box", **changes)]))
    monkeypatch.setattr(main, "MODEL_FILE", bad_file)

    response = client.get("/model")

    assert response.status_code == 500
    assert response.json()["detail"].startswith(f"Piece 2 (bad box): {field} is wrong.")


def test_only_our_frontend_is_allowed():
    ours = client.get("/model", headers={"Origin": "http://localhost:5173"})
    other = client.get("/model", headers={"Origin": "http://example.com"})
    assert ours.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "access-control-allow-origin" not in other.headers

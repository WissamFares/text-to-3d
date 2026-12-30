"""Run with: python -m pytest"""

import json
from math import cos, radians, sin

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import main
from models import Rod, pieces_checker, rod_to_cylinder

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


def make_rod(**changes):
    rod = {
        "name": "test rod",
        "shape": "rod",
        "start": [0, 0, 0],
        "end": [0, 1, 0],
        "radius": 0.1,
        "color": "#ff0000",
    }
    return Rod(**{**rod, **changes})


def place_like_threejs(cylinder, y):
    """Where a point on the cylinder's middle line, y above its center, ends up.

    This repeats what Three.js does: turn around z, then y, then x, then move.
    """
    turn_x, turn_y, turn_z = (radians(angle) for angle in cylinder.rotation)
    x, y, z = -sin(turn_z) * y, cos(turn_z) * y, 0
    x, z = cos(turn_y) * x + sin(turn_y) * z, -sin(turn_y) * x + cos(turn_y) * z
    y, z = cos(turn_x) * y - sin(turn_x) * z, sin(turn_x) * y + cos(turn_x) * z
    center_x, center_y, center_z = cylinder.position
    return [center_x + x, center_y + y, center_z + z]


@pytest.mark.parametrize(
    "start, end",
    [
        ([0, 0, 0], [0, 2, 0]),  # straight up
        ([0, 2, 0], [0, 0, 0]),  # straight down
        ([0, 1, 0], [3, 1, 0]),  # sideways: +x
        ([0, 1, 0], [-3, 1, 0]),  # -x
        ([0, 1, 0], [0, 1, 3]),  # +z
        ([0, 1, 0], [0, 1, -3]),  # -z
        ([0, 1, 0], [2, 1, -2]),  # sideways, between x and z
        ([1, 2, 3], [-2, 5, 1]),  # diagonal, going up
        ([-4, 6, 2], [3, 0.5, -1]),  # diagonal, going down
    ],
)
def test_rod_ends_are_in_the_right_place(start, end):
    cylinder = rod_to_cylinder(make_rod(start=start, end=end))
    _, height = cylinder.size
    assert place_like_threejs(cylinder, -height / 2) == pytest.approx(start, abs=1e-9)
    assert place_like_threejs(cylinder, height / 2) == pytest.approx(end, abs=1e-9)


@pytest.mark.parametrize(
    "changes",
    [
        {"end": [0, 0, 0]},  # the same point as start
        {"start": [0, 21, 0]},
        {"end": [0, -21, 0]},
        {"start": [-15, 0, 0], "end": [15, 0, 0]},  # too long
        {"radius": 0},
        {"radius": -1},
        {"radius": 21},
        {"end": [0, 1]},
        {"color": "red"},
    ],
)
def test_bad_rod_is_rejected(changes):
    with pytest.raises(ValidationError):
        make_rod(**changes)


def test_suv_file_may_not_use_rods():
    with pytest.raises(ValidationError):
        pieces_checker.validate_python([make_rod().model_dump()])


@pytest.mark.parametrize("wrong", [5, None, ["body"], {"name": "body"}, True])
def test_wrong_link_is_ignored(wrong):
    assert pieces_checker.validate_python([make_box(attached_to=wrong)])[0].attached_to is None
    assert make_rod(attached_to=wrong).attached_to is None


def test_link_is_optional_and_kept():
    without, with_link = pieces_checker.validate_python(
        [make_box(), make_box(name="window", attached_to="test box")]
    )
    assert without.attached_to is None
    assert with_link.attached_to == "test box"
    assert rod_to_cylinder(make_rod(attached_to="test box")).attached_to == "test box"


def test_every_suv_link_names_one_piece():
    pieces = client.get("/model").json()
    names = [piece["name"] for piece in pieces]
    links = [piece["attached_to"] for piece in pieces if "attached_to" in piece]
    assert len(links) == 21  # everything except the body
    assert all(names.count(link) == 1 for link in links)

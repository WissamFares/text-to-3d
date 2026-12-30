"""These tests use a fake Gemini, so they never use the real key or the free limit."""

import json
from math import cos, radians, sin

import httpx2
import pytest
from fastapi.testclient import TestClient
from google.genai._interactions_errors import APIError, APITimeoutError

import ai
import main
from models import ai_pieces_checker

client = TestClient(main.app)

BOX = {
    "name": "test box",
    "shape": "box",
    "size": [1, 1, 1],
    "position": [0, 0.5, 0],
    "rotation": [0, 0, 0],
    "color": "#ff0000",
}
GOOD = json.dumps([BOX])
BAD = json.dumps([{**BOX, "size": [1, -1, 1]}])


class FakeGemini:
    """Plays the role of genai.Client and gives the answers we prepared."""

    def __init__(self):
        self.answers = []
        self.requests = []  # what our code sent, so the tests can look at it
        self.interactions = self  # so that client.interactions.create(...) works

    def create(self, **request):
        self.requests.append(request)
        self.output_text = self.answers.pop(0)
        if isinstance(self.output_text, Exception):
            raise self.output_text
        return self


# autouse: every test gets the fake, so no test can call the real Gemini.
@pytest.fixture(autouse=True)
def gemini(monkeypatch):
    fake = FakeGemini()
    monkeypatch.setattr(ai.genai, "Client", lambda **options: fake)
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("GEMINI_MODEL", "fake-model")
    return fake


def generate(prompt="a red box"):
    return client.post("/generate", json={"prompt": prompt})


def gemini_error(code, message="problem"):
    """Build the same error the Google package raises for an HTTP code."""
    response = httpx2.Response(code, request=httpx2.Request("POST", "http://fake"))
    return APIError.generate(code, {"error": {"message": message}}, None, response)


def test_good_answer(gemini):
    gemini.answers = [GOOD]
    response = generate()
    assert response.status_code == 200
    assert response.json() == [BOX]
    assert len(gemini.requests) == 1
    assert gemini.requests[0]["input"] == "a red box"


@pytest.mark.parametrize("first_answer", [BAD, "this is not JSON", "[]", ""])
def test_bad_answer_is_retried_once(gemini, first_answer):
    gemini.answers = [first_answer, GOOD]
    assert generate().status_code == 200
    assert len(gemini.requests) == 2


def test_page_gets_a_rod_as_a_normal_cylinder(gemini):
    rod = {"name": "pole", "shape": "rod", "start": [0, 0, 0], "end": [2, 0, 0],
           "radius": 0.1, "color": "#ff0000"}
    gemini.answers = [json.dumps([BOX, rod])]
    assert generate().json() == [
        BOX,
        {"name": "pole", "shape": "cylinder", "size": [0.1, 2],
         "position": [1, 0, 0], "rotation": [0, 0, -90], "color": "#ff0000"},
    ]


def test_bad_rod_is_explained_to_the_ai(gemini):
    rod = {"name": "tail", "shape": "rod", "start": [1, 1, 1], "end": [1, 1, 1],
           "radius": 0.1, "color": "#ff0000"}
    gemini.answers = [json.dumps([BOX, rod]), GOOD]
    assert generate().status_code == 200
    message = gemini.requests[1]["input"]
    assert "Piece 2 (tail): end is wrong." in message
    assert "same point" in message


def test_retry_tells_the_ai_what_is_wrong(gemini):
    gemini.answers = [BAD, GOOD]
    generate()
    assert "Piece 1 (test box): size is wrong." in gemini.requests[1]["input"]


def test_two_bad_answers_give_an_error(gemini):
    gemini.answers = [BAD, BAD]
    response = generate()
    assert response.status_code == 502
    assert "invalid model twice" in response.json()["detail"]
    assert len(gemini.requests) == 2


@pytest.mark.parametrize("name", ["GEMINI_API_KEY", "GEMINI_MODEL"])
def test_missing_setting(gemini, monkeypatch, name):
    monkeypatch.delenv(name)
    response = generate()
    assert response.status_code == 500
    assert f"{name} is missing" in response.json()["detail"]
    assert gemini.requests == []


@pytest.mark.parametrize(
    "error, status, text",
    [
        (gemini_error(429), 429, "free Gemini limit"),
        (gemini_error(401), 500, "refused the key"),
        (gemini_error(400, "API key not valid"), 500, "refused the key"),
        (gemini_error(404), 500, "GEMINI_MODEL"),
        (gemini_error(503), 503, "busy"),
        (gemini_error(504), 504, "not responding"),
        (gemini_error(400), 502, "unexpected error"),
        (APITimeoutError(httpx2.Request("POST", "http://fake")), 504, "not responding"),
    ],
)
def test_gemini_errors_are_clear(gemini, error, status, text):
    gemini.answers = [error]
    response = generate()
    assert response.status_code == status
    assert text in response.json()["detail"]
    assert len(gemini.requests) == 1  # no retry: it would waste the free limit


@pytest.mark.parametrize("prompt", ["", "   ", "x" * 501])
def test_bad_prompt_is_rejected(gemini, prompt):
    assert generate(prompt).status_code == 422
    assert gemini.requests == []


def test_longest_prompt_is_accepted(gemini):
    gemini.answers = [GOOD]
    assert generate("x" * 500).status_code == 200


def test_example_follows_our_own_rules():
    ai_pieces_checker.validate_python(ai.EXAMPLE)
    ai_pieces_checker.validate_python(ai.ARM_EXAMPLE)
    ai_pieces_checker.validate_python(ai.ROOF_EXAMPLE)


def test_roof_example_meets_and_covers_the_walls():
    walls, _, front, back = ai.ROOF_EXAMPLE
    _, thickness, width = front["size"]
    _, center_y, center_z = front["position"]
    angle = radians(front["rotation"][0])

    # The highest edge of the front side is in the middle of the house (z = 0).
    # The back side is its mirror image, so the two sides meet there.
    top_z = center_z + sin(angle) * thickness / 2 - cos(angle) * width / 2
    assert top_z == pytest.approx(0, abs=0.01)
    assert back["position"][2] == -center_z
    assert back["rotation"][0] == -front["rotation"][0]

    # The lowest edge is outside the wall, and the roof is longer than the wall.
    bottom_z = center_z - sin(angle) * thickness / 2 + cos(angle) * width / 2
    assert bottom_z > walls["size"][2] / 2
    assert front["size"][0] > walls["size"][0]

    # The top edge of the wall is below the upper face of the roof.
    wall_y, wall_z = walls["size"][1], walls["size"][2] / 2
    height = (wall_y - center_y) * cos(angle) + (wall_z - center_z) * sin(angle)
    assert height < thickness / 2


def test_browser_may_send_json_from_our_page():
    headers = {
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    }
    assert client.options("/generate", headers=headers).status_code == 200


# --- Editing the current model ---

RED_BOX = {**BOX, "name": "red box"}
BLUE_BOX = {**RED_BOX, "color": "#0000ff"}


def edit(prompt="make it blue", pieces=(RED_BOX,)):
    return client.post("/edit", json={"prompt": prompt, "pieces": list(pieces)})


def test_edit_sends_the_model_and_returns_the_new_one(gemini):
    gemini.answers = [json.dumps([BLUE_BOX])]
    response = edit()
    assert response.status_code == 200
    assert response.json() == [BLUE_BOX]

    # The AI must see both the request and the current model.
    text = gemini.requests[0]["input"]
    assert "make it blue" in text
    assert '"name": "red box"' in text


def test_edit_works_with_braces_in_the_prompt(gemini):
    gemini.answers = [GOOD]
    assert edit(prompt="write {current} on it").status_code == 200
    assert "write {current} on it" in gemini.requests[0]["input"]


def test_edit_can_add_a_rod(gemini):
    rod = {"name": "pole", "shape": "rod", "start": [0, 1, 0], "end": [0, 3, 0],
           "radius": 0.1, "color": "#ffffff"}
    gemini.answers = [json.dumps([RED_BOX, rod])]
    old_box, pole = edit(prompt="add a pole").json()
    assert old_box == RED_BOX
    assert pole["shape"] == "cylinder"
    assert pole["position"] == [0, 2, 0]


def test_edit_retries_once_and_keeps_the_request(gemini):
    gemini.answers = [BAD, json.dumps([BLUE_BOX])]
    assert edit().json() == [BLUE_BOX]
    second = gemini.requests[1]["input"]
    assert "make it blue" in second
    assert "size is wrong" in second


def test_edit_fails_after_two_bad_answers(gemini):
    gemini.answers = [BAD, BAD]
    assert edit().status_code == 502
    assert len(gemini.requests) == 2


def test_edit_uses_the_same_error_messages(gemini):
    gemini.answers = [gemini_error(429)]
    response = edit()
    assert response.status_code == 429
    assert "free Gemini limit" in response.json()["detail"]


@pytest.mark.parametrize(
    "prompt, pieces",
    [
        ("", [RED_BOX]),
        ("x" * 501, [RED_BOX]),
        ("make it blue", []),
        ("make it blue", [RED_BOX] * 201),
        ("make it blue", [{**RED_BOX, "size": [1, -1, 1]}]),
        ("make it blue", [{**RED_BOX, "shape": "bxo"}]),
    ],
)
def test_edit_checks_what_the_page_sends(gemini, prompt, pieces):
    assert edit(prompt, pieces).status_code == 422
    assert gemini.requests == []


LID = {**BOX, "name": "lid", "position": [0, 1.1, 0], "attached_to": "test box"}


@pytest.mark.parametrize(
    "answer, expected",
    [
        ({}, "test box"),  # the AI forgot the field, so we put it back
        ({"attached_to": None}, None),  # the AI detached it
        ({"attached_to": "pole"}, "pole"),  # the AI attached it to something else
        ({"attached_to": 5}, None),  # nonsense is ignored
    ],
)
def test_edit_keeps_links(gemini, answer, expected):
    lid = {key: value for key, value in LID.items() if key != "attached_to"}
    gemini.answers = [json.dumps([BOX, {**lid, **answer}])]
    response = edit("make the lid red", [BOX, LID])
    assert response.status_code == 200
    assert response.json()[1].get("attached_to") == expected
    assert len(gemini.requests) == 1  # no retry
    assert '"attached_to": "test box"' in gemini.requests[0]["input"]


def test_edit_keeps_the_link_of_a_piece_that_becomes_a_rod(gemini):
    rod = {"name": "lid", "shape": "rod", "start": [0, 1, 0], "end": [0, 2, 0],
           "radius": 0.1, "color": "#ff0000"}
    gemini.answers = [json.dumps([BOX, rod])]
    assert edit("make the lid a pole", [BOX, LID]).json()[1]["attached_to"] == "test box"


def test_bad_links_do_not_waste_a_request(gemini):
    gemini.answers = [json.dumps([
        {**BOX, "name": "a", "attached_to": "b"},
        {**BOX, "name": "b", "attached_to": "a"},
        {**BOX, "name": "c", "attached_to": "missing"},
    ])]
    assert generate().status_code == 200
    assert len(gemini.requests) == 1

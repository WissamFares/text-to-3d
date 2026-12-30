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

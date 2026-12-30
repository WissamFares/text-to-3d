"""Asks Gemini to turn a sentence into a list of pieces."""

import json
import os
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types

# Google's docs show errors.APIError, but "interactions" raises this one instead.
# It is an internal file of the package, so check it again when you upgrade.
from google.genai._interactions_errors import APIConnectionError, APIError
from pydantic import ValidationError

from models import MAX_PIECES, MAX_POSITION, MAX_SIZE, explain_error, pieces_checker

# Puts the values from backend/.env where os.getenv can find them.
load_dotenv(Path(__file__).parent / ".env")

TIMEOUT_SECONDS = 60

EXAMPLE = [
    {"name": "pole", "shape": "cylinder", "size": [0.05, 2],
     "position": [0, 1, 0], "rotation": [0, 0, 0], "color": "#888888"},
    {"name": "sign", "shape": "box", "size": [0.8, 0.4, 0.05],
     "position": [0, 2.2, 0], "rotation": [0, 0, 0], "color": "#cc0000"},
]

INSTRUCTIONS = f"""
You build blocky 3D models from boxes and cylinders.
The user describes something. Answer with a JSON list of pieces that looks like it.
Every piece has exactly these fields: name, shape, size, position, rotation, color.

Space:
- 1 unit = 1 meter. y is up. The ground is y = 0, and nothing goes below it.
- "position" is the center of the piece: [x, y, z].
  A box 2 meters high that stands on the ground has y = 1.
- "rotation" is in degrees around the x, y and z axes.
- If the thing has a front, it points toward +x.

Shapes:
- "box": size is [length along x, height along y, width along z].
- "cylinder": size is [radius, height]. It stands along y.
  For the wheel of a car that points toward +x, use rotation [90, 0, 0].

Rules:
- Pieces must touch each other or the ground. Nothing floats, unless it should fly.
- Small details, like windows, stick out about 0.02 so they are visible.
- Keep the whole model within about 8 meters. Scale large things down to fit.
- Every size is above 0 and at most {MAX_SIZE}.
  Every position number is between -{MAX_POSITION} and {MAX_POSITION}.
- Use between 1 and {MAX_PIECES} pieces. 10 to 40 is usually enough.
- "color" is a hex color with 6 digits, like "#ff0000".

Example for "a red sign on a pole":
{json.dumps(EXAMPLE)}
"""

class AIError(Exception):
    """A problem we can explain to the user."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def ask_gemini(text: str) -> str:
    """Send one request to Gemini and return its answer as text."""
    key = os.getenv("GEMINI_API_KEY")
    model = os.getenv("GEMINI_MODEL")
    if not key:
        raise AIError(500, "GEMINI_API_KEY is missing in backend/.env.")
    if not model:
        raise AIError(500, "GEMINI_MODEL is missing in backend/.env.")

    client = genai.Client(
        api_key=key,
        http_options=types.HttpOptions(
            timeout=TIMEOUT_SECONDS * 1000,  # in milliseconds
            # Without this, one failed call uses up to 5 requests of the free limit.
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )

    try:
        interaction = client.interactions.create(
            model=model,
            system_instruction=INSTRUCTIONS,
            input=text,
            # Ask for JSON. We could also send a "schema" here, but in December 2026
            # other developers reported that it makes Gemini slow. INSTRUCTIONS
            # describes the fields instead, and models.py checks the answer.
            response_format={"type": "text", "mime_type": "application/json"},
            # "low" = think less and answer faster. "medium" and "high" are slower.
            generation_config={"thinking_level": "low"},
            store=False,  # we don't need Google to keep the conversation
        )
    except APIError as error:
        raise explain_gemini_error(error) from error

    return interaction.output_text or ""


def explain_gemini_error(error: APIError) -> AIError:
    """Turn an error from Gemini into a clear message."""
    code = error.status_code
    # Show Google's own words in the backend terminal, to help us find the cause.
    print(f"Gemini error: {error}")

    if isinstance(error, APIConnectionError) or code == 504:
        return AIError(504, "Gemini is not responding. Please try again in a moment.")
    if code in (500, 502, 503):
        return AIError(503, f"Gemini is busy or has a problem (code {code}). Please try again in a few minutes.")
    if code == 429:
        return AIError(429, "The free Gemini limit is reached. Wait a minute, or until tomorrow if it continues.")
    if code in (401, 403) or "api key" in str(error).lower():
        return AIError(500, "Gemini refused the key. Check GEMINI_API_KEY in backend/.env.")
    if code == 404:
        return AIError(500, "Gemini does not know this model. Check GEMINI_MODEL in backend/.env.")
    return AIError(502, f"Gemini returned an unexpected error (code {code}).")


def check_answer(answer: str):
    """Return (pieces, "") if the answer is good, or (None, problem) if not."""
    try:
        # json.loads only reads data. It never runs anything the AI wrote.
        data = json.loads(answer)
        return pieces_checker.validate_python(data), ""
    except json.JSONDecodeError as error:
        return None, f"The answer is not valid JSON: {error}"
    except ValidationError as error:
        return None, explain_error(error, data)


def generate_pieces(prompt: str):
    """Turn the user's sentence into a checked list of pieces."""
    answer = ask_gemini(prompt)
    pieces, problem = check_answer(answer)

    if problem:
        # Second and last try: show the AI its own answer and what is wrong.
        answer = ask_gemini(
            f"{prompt}\n\nYour previous answer was:\n{answer}\n\n"
            f"It has this problem: {problem}\nSend the full corrected list."
        )
        pieces, problem = check_answer(answer)

    if problem:
        raise AIError(502, f"The AI gave an invalid model twice. {problem}")
    return pieces

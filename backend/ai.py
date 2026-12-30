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

from models import (
    MAX_PIECES,
    MAX_POSITION,
    MAX_SIZE,
    Rod,
    ai_pieces_checker,
    explain_error,
    rod_to_cylinder,
)

# Puts the values from backend/.env where os.getenv can find them.
load_dotenv(Path(__file__).parent / ".env")

TIMEOUT_SECONDS = 60

EXAMPLE = [
    {"name": "pole", "shape": "cylinder", "size": [0.05, 2],
     "position": [0, 1, 0], "rotation": [0, 0, 0], "color": "#888888"},
    {"name": "sign", "shape": "box", "size": [0.8, 0.4, 0.05],
     "position": [0, 2.2, 0], "rotation": [0, 0, 0], "color": "#cc0000",
     "attached_to": "pole"},
]

# Two rods that share the elbow, so there is no gap.
ARM_EXAMPLE = [
    {"name": "upper arm", "shape": "rod", "start": [0, 1.4, 0.4],
     "end": [0, 1.5, 0.8], "radius": 0.08, "color": "#888888"},
    {"name": "forearm", "shape": "rod", "start": [0, 1.5, 0.8],
     "end": [0, 2, 0.9], "radius": 0.08, "color": "#888888",
     "attached_to": "upper arm"},
]

# The two roof sides meet at the top. The gable is a turned box, half hidden in
# the walls. It fills the triangle under the roof.
ROOF_EXAMPLE = [
    {"name": "walls", "shape": "box", "size": [4, 2.5, 3],
     "position": [0, 1.25, 0], "rotation": [0, 0, 0], "color": "#eeddbb"},
    {"name": "gable", "shape": "box", "size": [3.98, 2.12, 2.12],
     "position": [0, 2.5, 0], "rotation": [45, 0, 0], "color": "#eeddbb",
     "attached_to": "walls"},
    {"name": "roof front", "shape": "box", "size": [4.4, 0.2, 2.75],
     "position": [0, 3.2, 0.9], "rotation": [45, 0, 0], "color": "#aa2222",
     "attached_to": "walls"},
    {"name": "roof back", "shape": "box", "size": [4.4, 0.2, 2.75],
     "position": [0, 3.2, -0.9], "rotation": [-45, 0, 0], "color": "#aa2222",
     "attached_to": "walls"},
]

INSTRUCTIONS = f"""
You build blocky 3D models from boxes, cylinders and rods.
The user describes something. Answer with a JSON list of pieces that looks like it.
A box or cylinder has these fields: name, shape, size, position, rotation, color.
A rod has these fields: name, shape, start, end, radius, color.
Every piece can also have the field attached_to.

Space:
- 1 unit = 1 meter. y is up. The ground is y = 0, and nothing goes below it.
- "position" is the center of the piece: [x, y, z].
  A box 2 meters high that stands on the ground has y = 1.
- "rotation" is in degrees around the x, y and z axes.
- If the thing has a front, it points toward +x.

Shapes:
- "box": size is [length along x, height along y, width along z].
- "cylinder": size is [radius, height]. It stands along y.
  Use it for wheels and other round parts that are not tilted.
  For the wheel of a car that points toward +x, use rotation [90, 0, 0].
- "rod": a round bar from the point "start" [x, y, z] to the point "end" [x, y, z].
  Use it for arms, legs, tails, branches and poles, and for every tilted cylinder.
  It needs no size, position or rotation.

Attached pieces:
- "attached_to" is the name of the piece that this piece sits on. When the user
  resizes or deletes that piece, the attached pieces follow.
- Examples: a hubcap is attached to its wheel, a window to the cabin, an eye to
  the head, a hand to the arm, and the head, arms and wheels to the body.
- Every piece needs its own name, like "wheel front left" and "wheel front right".
- The main piece, like the body, has no attached_to. Never make a circle.

Tilted boxes:
- First choose the two end points. The center is halfway between them, and the
  length is the distance between them. Then find the angle A with these rules.
- Turn a box around one axis only.
- A box turned A degrees around z: its length points along (cos A, sin A, 0).
  Around x: its width points along (0, -sin A, cos A).

Rules:
- Pieces must touch each other or the ground. Nothing floats, unless it should fly.
- Connected rods share exactly the same joint point: the "start" of the next rod
  is the "end" of the last one. Where a rod joins a body, put its end about 0.05
  inside the body. Other connected parts overlap by about 0.05.
- Small details, like eyes, windows and lights: their outer face sticks out about
  0.02 from the surface, and also from any other piece in front of it.
- Keep the whole model within about 8 meters. Scale large things down to fit.
- Every size is above 0 and at most {MAX_SIZE}.
  Every position number is between -{MAX_POSITION} and {MAX_POSITION}.
- Use between 1 and {MAX_PIECES} pieces. 10 to 40 is usually enough.
- "color" is a hex color with 6 digits, like "#ff0000".

Example for "a red sign on a pole":
{json.dumps(EXAMPLE)}

Example of a raised arm with an elbow:
{json.dumps(ARM_EXAMPLE)}

Example of a house with a two-sided roof:
{json.dumps(ROOF_EXAMPLE)}

Before you answer, check every piece: does it touch its neighbor, and can you see
every small detail? Correct the numbers if not.
"""

# What we send when the user wants to change the current model.
EDIT_REQUEST = """
Here is the current model:
{current}

Change it like this: {prompt}

Rules for this change:
- Answer with the full list: every piece of the model, not only the changed ones.
- Change only what was asked.
- Copy every other piece exactly as it is: same name, shape, size, position,
  rotation, color and attached_to. Keep the same order, and put new pieces at
  the end.
- If you move or resize a piece, also move the pieces attached to it.
- New pieces can be boxes, cylinders or rods.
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
        pieces = ai_pieces_checker.validate_python(data)
    except json.JSONDecodeError as error:
        return None, f"The answer is not valid JSON: {error}"
    except ValidationError as error:
        return None, explain_error(error, data)

    # The page only knows boxes and cylinders, so turn every rod into a cylinder.
    return [rod_to_cylinder(p) if isinstance(p, Rod) else p for p in pieces], ""


def ask_for_pieces(text: str):
    """Send the text to the AI and return a checked list of pieces."""
    answer = ask_gemini(text)
    pieces, problem = check_answer(answer)

    if problem:
        # Second and last try: show the AI its own answer and what is wrong.
        answer = ask_gemini(
            f"{text}\n\nYour previous answer was:\n{answer}\n\n"
            f"It has this problem: {problem}\nSend the full corrected list."
        )
        pieces, problem = check_answer(answer)

    if problem:
        raise AIError(502, f"The AI gave an invalid model twice. {problem}")
    return pieces


def generate_pieces(prompt: str):
    """Make a new model from the user's sentence."""
    return ask_for_pieces(prompt)


def keep_links(old_pieces, new_pieces):
    """If the AI forgot to copy attached_to, take it from the old piece."""
    old_links = {piece.name: piece.attached_to for piece in old_pieces}
    for piece in new_pieces:
        # Only if the AI didn't write the field. null means: not attached any more.
        if "attached_to" not in piece.model_fields_set:
            piece.attached_to = old_links.get(piece.name)
    return new_pieces


def edit_pieces(prompt: str, pieces):
    """Change the current model the way the user asks."""
    # exclude_none leaves out the attached_to of pieces that don't have one.
    current = json.dumps([piece.model_dump(exclude_none=True) for piece in pieces])
    new_pieces = ask_for_pieces(EDIT_REQUEST.format(current=current, prompt=prompt))
    return keep_links(pieces, new_pieces)

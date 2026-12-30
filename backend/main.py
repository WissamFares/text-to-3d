"""The backend: it reads suv.json, checks it and sends it to the page."""

import json
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError

from models import Pieces, pieces_checker

MODEL_FILE = Path(__file__).parent / "suv.json"

app = FastAPI()

# Browsers block a page from reading another address unless that address
# allows it. We allow only our own frontend.
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"])


def explain_error(error: ValidationError, data) -> str:
    """Turn Pydantic's first error into one readable sentence."""
    first = error.errors()[0]
    location = first["loc"]  # for example (2, "box", "size", 0)

    if not location:  # the problem is the list itself, not one piece
        return f"The list of pieces is wrong: {first['msg']}"

    index = location[0]
    piece = data[index]
    name = piece.get("name", "no name") if isinstance(piece, dict) else "no name"
    # Skip the index and the shape, and keep the field, for example "size".
    field = location[2] if len(location) > 2 else "shape"
    return f"Piece {index + 1} ({name}): {field} is wrong. {first['msg']}"


@app.get("/model")
def get_model() -> Pieces:
    try:
        data = json.loads(MODEL_FILE.read_text(encoding="utf-8"))
        return pieces_checker.validate_python(data)
    except FileNotFoundError:
        message = f"{MODEL_FILE.name} was not found"
    except json.JSONDecodeError as error:
        message = f"{MODEL_FILE.name} is not valid JSON: {error}"
    except ValidationError as error:
        message = explain_error(error, data)

    raise HTTPException(status_code=500, detail=message)

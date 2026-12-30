"""The backend: it sends 3D models to the page."""

import json
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, StringConstraints, ValidationError

from ai import AIError, edit_pieces, generate_pieces
from models import Pieces, explain_error, pieces_checker

MODEL_FILE = Path(__file__).parent / "suv.json"

app = FastAPI()

# Browsers block a page from reading another address unless that address
# allows it. We allow only our own frontend.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class GenerateRequest(BaseModel):
    """What the page sends: {"prompt": "a red house"}."""

    prompt: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
    ]


class EditRequest(GenerateRequest):
    """The same prompt, plus the model to change."""

    pieces: Pieces


# exclude_none: a piece without attached_to is sent without that field.
@app.get("/model", response_model_exclude_none=True)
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


@app.post("/generate", response_model_exclude_none=True)
def generate(request: GenerateRequest) -> Pieces:
    try:
        return generate_pieces(request.prompt)
    except AIError as error:
        raise HTTPException(status_code=error.status_code, detail=error.message)


@app.post("/edit", response_model_exclude_none=True)
def edit(request: EditRequest) -> Pieces:
    try:
        return edit_pieces(request.prompt, request.pieces)
    except AIError as error:
        raise HTTPException(status_code=error.status_code, detail=error.message)

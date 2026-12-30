"""The rules for a 3D model. They match frontend/src/types.ts."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

MAX_SIZE = 20  # meters
MAX_POSITION = 20  # meters from the center, in every direction
MAX_PIECES = 200

# One number, with its rules.
Size = Annotated[float, Field(gt=0, le=MAX_SIZE)]  # gt = greater than, le = less or equal
Coordinate = Annotated[float, Field(ge=-MAX_POSITION, le=MAX_POSITION)]


class PieceBase(BaseModel):
    """The parts that every piece has, whatever its shape."""

    # Python's JSON reader accepts "NaN" and "Infinity" as numbers. We don't.
    model_config = ConfigDict(allow_inf_nan=False)

    name: str
    position: list[Coordinate] = Field(min_length=3, max_length=3)  # [x, y, z]
    rotation: list[float] = Field(min_length=3, max_length=3)  # degrees
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")  # for example "#ff0000"


class Box(PieceBase):
    shape: Literal["box"]
    size: list[Size] = Field(min_length=3, max_length=3)  # [length, height, width]


class Cylinder(PieceBase):
    shape: Literal["cylinder"]
    size: list[Size] = Field(min_length=2, max_length=2)  # [radius, height]


# A piece is a box or a cylinder. Pydantic looks at "shape" to know which one.
Piece = Annotated[Box | Cylinder, Field(discriminator="shape")]

# A model is a list of 1 to 200 pieces.
Pieces = Annotated[list[Piece], Field(min_length=1, max_length=MAX_PIECES)]

# Checks a plain Python list against the rules above.
pieces_checker = TypeAdapter(Pieces)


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

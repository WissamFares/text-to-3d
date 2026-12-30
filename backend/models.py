"""The rules for a 3D model. They match frontend/src/types.ts."""

import math
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    TypeAdapter,
    ValidationError,
    ValidationInfo,
    field_validator,
)

MAX_SIZE = 20  # meters
MAX_POSITION = 20  # meters from the center, in every direction
MAX_PIECES = 200

# One number, with its rules.
Size = Annotated[float, Field(gt=0, le=MAX_SIZE)]  # gt = greater than, le = less or equal
Coordinate = Annotated[float, Field(ge=-MAX_POSITION, le=MAX_POSITION)]

# The name of the piece it sits on, for example a hubcap on its wheel. A wrong
# value becomes None instead of an error, so it never wastes a Gemini request.
# The page ignores names that don't exist, see frontend/src/attached.ts.
AttachedTo = Annotated[
    str | None, BeforeValidator(lambda value: value if isinstance(value, str) else None)
]


class PieceBase(BaseModel):
    """The parts that every piece has, whatever its shape."""

    # Python's JSON reader accepts "NaN" and "Infinity" as numbers. We don't.
    model_config = ConfigDict(allow_inf_nan=False)

    name: str
    position: list[Coordinate] = Field(min_length=3, max_length=3)  # [x, y, z]
    rotation: list[float] = Field(min_length=3, max_length=3)  # degrees
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")  # for example "#ff0000"
    attached_to: AttachedTo = None


class Box(PieceBase):
    shape: Literal["box"]
    size: list[Size] = Field(min_length=3, max_length=3)  # [length, height, width]


class Cylinder(PieceBase):
    shape: Literal["cylinder"]
    size: list[Size] = Field(min_length=2, max_length=2)  # [radius, height]


class Rod(BaseModel):
    """A cylinder described by its two ends. Only the AI uses it: we turn it into
    a normal cylinder before the page gets it, so the AI needs no angles."""

    model_config = ConfigDict(allow_inf_nan=False)

    name: str
    shape: Literal["rod"]
    start: list[Coordinate] = Field(min_length=3, max_length=3)  # [x, y, z]
    end: list[Coordinate] = Field(min_length=3, max_length=3)  # [x, y, z]
    radius: Size
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    attached_to: AttachedTo = None

    @field_validator("end")
    @classmethod
    def check_length(cls, end, info: ValidationInfo):
        start = info.data.get("start")
        if start is None:  # start is wrong too, and has its own error
            return end
        length = math.dist(start, end)
        if length < 0.001:
            raise ValueError("start and end are the same point")
        if length > MAX_SIZE:
            raise ValueError(f"the rod is longer than {MAX_SIZE}")
        return end


def rod_to_cylinder(rod: Rod) -> Cylinder:
    """Find the center, height and rotation that put both ends in the right place."""
    # How far the rod goes along x, y and z.
    dx, dy, dz = (e - s for s, e in zip(rod.start, rod.end))

    # A cylinder stands along y. Three.js turns it around z first, then around x.
    # atan2 gives the angle of a direction. It also works straight up and down.
    turn_z = math.degrees(math.atan2(-dx, math.hypot(dy, dz)))
    turn_x = math.degrees(math.atan2(dz, dy))

    cylinder = Cylinder(
        name=rod.name,
        shape="cylinder",
        size=[rod.radius, math.dist(rod.start, rod.end)],
        position=[(s + e) / 2 for s, e in zip(rod.start, rod.end)],
        rotation=[turn_x, 0, turn_z],
        color=rod.color,
    )
    # Pydantic remembers which fields the AI wrote, and keep_links in ai.py needs
    # that. So only copy the link if the AI wrote it.
    if "attached_to" in rod.model_fields_set:
        cylinder.attached_to = rod.attached_to
    return cylinder


# A piece is a box or a cylinder. Pydantic looks at "shape" to know which one.
Piece = Annotated[Box | Cylinder, Field(discriminator="shape")]

# A model is a list of 1 to 200 pieces.
Pieces = Annotated[list[Piece], Field(min_length=1, max_length=MAX_PIECES)]

# Checks a plain Python list against the rules above.
pieces_checker = TypeAdapter(Pieces)

# The same for the AI's answer, where a piece can also be a rod.
AIPiece = Annotated[Box | Cylinder | Rod, Field(discriminator="shape")]
ai_pieces_checker = TypeAdapter(
    Annotated[list[AIPiece], Field(min_length=1, max_length=MAX_PIECES)]
)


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

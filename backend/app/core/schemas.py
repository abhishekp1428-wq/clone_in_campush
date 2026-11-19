"""Base class for API request/response models: camelCase JSON, strict input."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    """JSON uses camelCase; Python uses snake_case. Unknown request fields are rejected.

    A NUL in a text field (which PostgreSQL can't store) is refused where the
    field is cleaned, with that field's own code (``message_invalid``…). For
    any field without such a check, the database's refusal is answered as a
    422 rather than a 500 (``core.errors``); a NUL in the path or query never
    reaches a route (``core.middleware.NulGuardMiddleware``).
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        str_strip_whitespace=True,
    )

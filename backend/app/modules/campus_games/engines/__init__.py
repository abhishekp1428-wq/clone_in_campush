"""Server-authoritative game engines for Campus Games."""

from app.modules.campus_games.engines import chess, ludo, quiz, word
from app.modules.campus_games.engines.ludo import GameRuleError

__all__ = ["GameRuleError", "chess", "ludo", "quiz", "word"]

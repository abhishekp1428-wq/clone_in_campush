import type { NavigateFunction } from "react-router-dom";
import { campusGamePath } from "@/app/routes";
import { campusService } from "@/services";
import { isApiError } from "@/services/api";

/**
 * "Finish the game you're in" is only useful with a way there: a student who
 * closed the app mid-game has none. Returns whether it took them back.
 */
export async function backToGame(error: unknown, navigate: NavigateFunction): Promise<boolean> {
  if (!isApiError(error) || error.code !== "already_playing") return false;
  const gameId = await campusService.currentGame().catch(() => null);
  if (gameId) navigate(campusGamePath(gameId));
  return gameId !== null;
}

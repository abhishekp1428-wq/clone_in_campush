import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isRecord } from "@/lib/parse";

/** Pass as navigation state when linking deeper, so "back" can return exactly. */
export const CAN_GO_BACK = { canGoBack: true } as const;

/**
 * Back that respects the hierarchy: returns to the previous screen when we got
 * here by linking deeper (keeping its scroll and state), otherwise goes to
 * `fallback` (e.g. after a refresh or a deep link).
 */
export function useBackNavigation(fallback: string): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  const canGoBack = isRecord(location.state) && location.state.canGoBack === true;
  return useCallback(() => {
    if (canGoBack) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [canGoBack, fallback, navigate]);
}

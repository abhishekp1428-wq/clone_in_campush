import { useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { isRecord } from "@/lib/parse";

/**
 * An overlay (like a profile view) whose open state lives in the URL, e.g.
 * `?view=cc-aarushi`. Opening pushes a history entry, so the phone's back
 * gesture closes the overlay instead of leaving the screen.
 */
export function useOverlayParam(
  name: string,
): [value: string | null, open: (value: string) => void, close: () => void] {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const value = params.get(name);
  const pushedHere = isRecord(location.state) && location.state.overlay === name;

  const open = useCallback(
    (next: string) => {
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          updated.set(name, next);
          return updated;
        },
        { state: { overlay: name } },
      );
    },
    [name, setParams],
  );

  const close = useCallback(() => {
    if (pushedHere) {
      navigate(-1);
      return;
    }
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        updated.delete(name);
        return updated;
      },
      { replace: true },
    );
  }, [name, navigate, pushedHere, setParams]);

  return [value, open, close];
}

import { createContext, useContext } from "react";

export const OpenSheet = createContext<() => void>(() => undefined);

/** Opens the install sheet from outside a button: a redirected deep link, say. */
export function useOpenGetApp(): () => void {
  return useContext(OpenSheet);
}

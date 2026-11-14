import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Rendered instead of the children after a crash, with what went wrong. */
  fallback: (reset: () => void, error: Error | null) => ReactNode;
  /** Changing this clears a previous error (e.g. the current route). */
  resetKey?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
  resetKey?: string;
}

/**
 * The one line of a crash worth putting on screen. A student can't act on a
 * stack trace, but they can read this back to us — and without it a crash on
 * someone else's phone tells us nothing, because the app reports to no service
 * and its console is only visible over a USB cable.
 */
export function crashDetail(error: Error | null): string | null {
  const message = error?.message.trim();
  if (!message) return null;
  return message.length > 160 ? `${message.slice(0, 159)}…` : message;
}

/** Keeps a rendering error in one screen from taking down the whole app. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, resetKey: this.props.resetKey };

  // React hands over whatever was thrown, and that isn't always an Error.
  static getDerivedStateFromError(thrown: unknown): Partial<ErrorBoundaryState> {
    return { error: thrown instanceof Error ? thrown : new Error(String(thrown)) };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Screen crashed", error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render(): ReactNode {
    const { error } = this.state;
    return error ? this.props.fallback(this.reset, error) : this.props.children;
  }
}

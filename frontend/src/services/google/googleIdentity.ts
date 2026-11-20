// Google Identity Services (https://developers.google.com/identity/gsi/web).
// Google renders the "Continue with Google" button and its account chooser; the
// result is an ID token that only the API can verify. Nothing here decides who
// the student is.

export interface GoogleCredentialResponse {
  /** The ID token (a JWT signed by Google). */
  credential: string;
}

interface IdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  ux_mode?: "popup" | "redirect";
  auto_select?: boolean;
  context?: "signin" | "signup" | "use";
  itp_support?: boolean;
  use_fedcm_for_button?: boolean;
}

export interface GoogleButtonOptions {
  type?: "standard" | "icon";
  theme?: "outline-solid" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  /** Pixels, 200–400. */
  width?: number;
}

interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize(config: IdConfiguration): void;
      renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
      disableAutoSelect(): void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityApi;
  }
}

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let loading: Promise<GoogleIdentityApi> | null = null;

/** Loads Google's script once; a failed load can be retried. */
export function loadGoogleIdentity(): Promise<GoogleIdentityApi> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!loading) {
    loading = new Promise<GoogleIdentityApi>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve(window.google);
        else reject(new Error("Google Identity Services did not initialise."));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error("Google Identity Services failed to load."));
      };
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

/** Renders Google's button into `parent`; `onCredential` receives each sign-in. */
export async function renderGoogleButton(
  parent: HTMLElement,
  clientId: string,
  onCredential: (credential: string) => void,
  options: GoogleButtonOptions,
): Promise<void> {
  const google = await loadGoogleIdentity();
  google.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => onCredential(response.credential),
    ux_mode: "popup",
    auto_select: false,
    context: "signin",
    itp_support: true,
    use_fedcm_for_button: true,
  });
  google.accounts.id.renderButton(parent, options);
}

/** After logging out, stop Google from silently picking the same account next time. */
export function forgetGoogleSelection(): void {
  window.google?.accounts?.id?.disableAutoSelect();
}

/**
 * The email inside a Google ID token, for display only (e.g. "Signed in as …").
 * The token is verified by the API; nothing is decided from this value.
 */
export function emailInCredential(credential: string): string | null {
  const payload = credential.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const claims: unknown = JSON.parse(json);
    if (typeof claims === "object" && claims !== null && "email" in claims) {
      const { email } = claims;
      return typeof email === "string" ? email : null;
    }
    return null;
  } catch {
    return null;
  }
}

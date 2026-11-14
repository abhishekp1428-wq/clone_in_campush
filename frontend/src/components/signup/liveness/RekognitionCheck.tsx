// Amazon Rekognition Face Liveness, run by AWS's own component. Loaded only on
// the camera step (it brings its face-detection runtime with it). The video
// goes straight from the browser to Rekognition with the short-lived, narrowly
// scoped credentials the API issued for this session; the API then asks
// Rekognition for the verdict. Nothing here decides whether the student passed.
import "@aws-amplify/ui-react/styles.css";
import { createTheme, ThemeProvider } from "@aws-amplify/ui-react";
import {
  FaceLivenessDetectorCore,
  type AwsCredentialProvider,
  type ErrorState,
} from "@aws-amplify/ui-react-liveness";
import { useMemo } from "react";
import type { LivenessSession } from "@/services/liveness/LivenessService";

/**
 * Campus Crush's colours, given to AWS's component.
 *
 * The oval and the colour sequence are Rekognition's and cannot be changed:
 * reading how those colours fall on a real face is precisely what tells a
 * person apart from a photograph held up to the lens. What can change is
 * everything around them — the surface, the words, the button — and left
 * unstyled they arrive in Amplify's default blue and white, which is what makes
 * the step feel like someone else's app bolted onto this one.
 *
 * AWS's own photosensitivity warning is deliberately left in place. It is the
 * one screen that gives someone a chance to stop before the flashing starts,
 * and it is also part of why the step reads as a check rather than a game.
 *
 * Literal hex values, because this is handed to a library rather than resolved
 * by Tailwind: `ink` and `paper` from src/index.css, and the rani pink.
 */
const INK = "#21081c";
const PAPER = "#ffeeea";
const RANI = "#ff1a7d";

const theme = createTheme({
  name: "campus-crush-liveness",
  tokens: {
    colors: {
      background: {
        primary: { value: INK },
        secondary: { value: "#2d1127" },
        error: { value: "#2d1127" },
      },
      font: {
        primary: { value: PAPER },
        secondary: { value: "rgba(255, 238, 234, 0.72)" },
        tertiary: { value: "rgba(255, 238, 234, 0.6)" },
        error: { value: RANI },
      },
      border: { primary: { value: "rgba(255, 238, 234, 0.16)" } },
      brand: {
        primary: {
          10: { value: "#3a1430" },
          80: { value: RANI },
          90: { value: "#e6156f" },
          100: { value: "#cc1362" },
        },
      },
    },
    components: {
      button: {
        primary: {
          backgroundColor: { value: RANI },
          color: { value: INK },
          _hover: { backgroundColor: { value: "#e6156f" } },
          _focus: { backgroundColor: { value: "#e6156f" }, color: { value: INK } },
          _active: { backgroundColor: { value: "#cc1362" } },
        },
      },
    },
  },
});

interface RekognitionCheckProps {
  session: LivenessSession;
  /** The student finished the camera part; ask the server for the decision. */
  onFinished: () => void;
  onError: (state: ErrorState) => void;
  onCancel: () => void;
}

export default function RekognitionCheck({
  session,
  onFinished,
  onError,
  onCancel,
}: RekognitionCheckProps) {
  const credentialProvider = useMemo<AwsCredentialProvider>(
    () => async () => {
      const credentials = session.credentials;
      if (!credentials) throw new Error("The verification session has no credentials.");
      return credentials;
    },
    [session.credentials],
  );

  if (!session.region) {
    throw new Error("The verification session has no region.");
  }

  return (
    <ThemeProvider theme={theme} colorMode="dark">
      <FaceLivenessDetectorCore
        sessionId={session.providerSessionId}
        region={session.region}
        onAnalysisComplete={async () => onFinished()}
        onError={(error) => onError(error.state)}
        onUserCancel={onCancel}
        config={{ credentialProvider }}
      />
    </ThemeProvider>
  );
}

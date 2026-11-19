// Amazon Rekognition Face Liveness, run by AWS's own component. Loaded only on
// the camera step (it brings its face-detection runtime with it). The video
// goes straight from the browser to Rekognition with the short-lived, narrowly
// scoped credentials the API issued for this session; the API then asks
// Rekognition for the verdict. Nothing here decides whether the student passed.
import "@aws-amplify/ui-react/styles.css";
import "./rekognition.css";
import { createTheme, ThemeProvider } from "@aws-amplify/ui-react";
import {
  FaceLivenessDetectorCore,
  type AwsCredentialProvider,
  type ErrorState,
  type FaceLivenessDetectorCoreProps,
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
 * AWS's start screen is skipped (`disableStartScreen`): our get-ready step
 * replaces it, so the student arrives here already framed, after a 3·2·1. Its
 * photosensitivity warning went with it, so the same warning is given earlier,
 * on our intro, before anything flashes (HumanIntroStep). Don't remove one
 * without the other.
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

/**
 * AWS's prompts, in the app's words and spelling. Same meaning, so a hint
 * still tells the student exactly what AWS's check is waiting for.
 */
const DISPLAY_TEXT: FaceLivenessDetectorCoreProps["displayText"] = {
  hintCenterFaceText: "Center your face",
  hintFaceOffCenterText: "Move your face into the oval",
  hintMoveFaceFrontOfCameraText: "Move your face in front of the camera",
  hintCanNotIdentifyText: "Move your face in front of the camera",
  hintTooManyFacesText: "Only one person should be visible",
  hintFaceDetectedText: "Face found",
  hintTooCloseText: "Move slightly away",
  hintTooFarText: "Move a little closer",
  hintMatchIndicatorText: "Halfway there. Keep moving closer.",
  hintConnectingText: "Connecting to Amazon…",
  hintVerifyingText: "Checking…",
  hintCheckCompleteText: "Done",
  hintIlluminationTooBrightText: "Find softer light",
  hintIlluminationTooDarkText: "Find a little more light",
  hintIlluminationNormalText: "The light looks good",
  hintHoldFaceForFreshnessText: "Hold still",
  waitingCameraPermissionText: "Allow the camera when your phone asks.",
  a11yVideoLabelText: "Your camera, for the live check",
  cancelLivenessCheckText: "Stop the check",
  recordingIndicatorText: "Live",
};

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
        disableStartScreen
        displayText={DISPLAY_TEXT}
      />
    </ThemeProvider>
  );
}

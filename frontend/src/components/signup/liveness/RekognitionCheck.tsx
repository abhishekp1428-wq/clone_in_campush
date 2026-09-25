// Amazon Rekognition Face Liveness, run by AWS's own component. Loaded only on
// the camera step (it brings its face-detection runtime with it). The video
// goes straight from the browser to Rekognition with the short-lived, narrowly
// scoped credentials the API issued for this session; the API then asks
// Rekognition for the verdict. Nothing here decides whether the student passed.
import "@aws-amplify/ui-react/styles.css";
import {
  FaceLivenessDetectorCore,
  type AwsCredentialProvider,
  type ErrorState,
} from "@aws-amplify/ui-react-liveness";
import { useMemo } from "react";
import type { LivenessSession } from "@/services/liveness/LivenessService";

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
    <FaceLivenessDetectorCore
      sessionId={session.providerSessionId}
      region={session.region}
      onAnalysisComplete={async () => onFinished()}
      onError={(error) => onError(error.state)}
      onUserCancel={onCancel}
      config={{ credentialProvider }}
    />
  );
}

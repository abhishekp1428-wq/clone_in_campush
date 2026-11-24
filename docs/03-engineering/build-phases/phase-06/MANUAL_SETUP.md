# Phase 6 manual setup

Full rows are in [MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md).

| ID | What | Blocks |
|---|---|---|
| MW-018 | IAM: the **liveness client role**, whose trust policy allows only the API task role to assume it and whose permission policy allows only `rekognition:StartFaceLivenessSession`. The **API task role** gets `rekognition:CreateFaceLivenessSession`, `rekognition:GetFaceLivenessSessionResults` and `sts:AssumeRole` on that role. Task definition: `LIVENESS_PROVIDER=aws_rekognition`, `LIVENESS_REGION=ap-south-1`, `LIVENESS_CLIENT_ROLE_ARN=<role>` | Sign-up in staging |
| MW-019 | Choose and confirm the threshold with real staging tries: a phone, a laptop, and a photo held up to the camera. Record the chosen value | Production launch |
| MW-020 | Legal review: consent wording and notice for liveness processing (DPDP Act 2023), and the AWS data-processing terms for Rekognition in `ap-south-1` | Production launch |
| MW-016 (updated) | The CSP must also allow the liveness component: `connect-src https://cdn.liveness.rekognition.amazonaws.com wss://streaming-rekognition.ap-south-1.amazonaws.com https://streaming-rekognition.ap-south-1.amazonaws.com`, `script-src 'wasm-unsafe-eval'`, `worker-src blob:`, `media-src blob: mediastream:` | Production launch |

No secrets are involved: the API uses its task role, and the browser gets 15-minute credentials that can only start a check.

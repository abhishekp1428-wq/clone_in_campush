// Prototype OTP provider: no email is sent and every address accepts the same
// fixed demo code, which the verification screen displays.
import { simulateLatency } from "@/services/latency";
import type { OtpDispatch, OtpService } from "./OtpService";

const DEMO_CODE = "123456";
const CODE_LIFETIME_MS = 120_000;
const SEND_LATENCY_MS = 700;
const RESEND_LATENCY_MS = 600;
const VERIFY_LATENCY_MS = 650;

export class MockOtpService implements OtpService {
  readonly demoCode = DEMO_CODE;

  async sendCode(_email: string): Promise<OtpDispatch> {
    await simulateLatency(SEND_LATENCY_MS);
    return { expiresAt: Date.now() + CODE_LIFETIME_MS };
  }

  async resendCode(_email: string): Promise<OtpDispatch> {
    await simulateLatency(RESEND_LATENCY_MS);
    return { expiresAt: Date.now() + CODE_LIFETIME_MS };
  }

  async verifyCode(_email: string, code: string): Promise<boolean> {
    await simulateLatency(VERIFY_LATENCY_MS);
    return code === DEMO_CODE;
  }
}

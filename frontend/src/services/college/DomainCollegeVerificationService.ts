// Prototype check: an account "belongs" to the college when its email is on the
// college domain. A real service would confirm enrolment server-side.
import { simulateLatency } from "@/services/latency";
import type { CollegeVerificationService } from "./CollegeVerificationService";

const GOOGLE_CHECK_LATENCY_MS = 900;

export class DomainCollegeVerificationService
  implements CollegeVerificationService
{
  private readonly domain: string;

  constructor(domain: string) {
    this.domain = domain;
  }

  isCollegeEmail(email: string): boolean {
    return email.trim().toLowerCase().endsWith(`@${this.domain}`);
  }

  async verifyGoogleAccount(email: string): Promise<{ verified: boolean }> {
    await simulateLatency(GOOGLE_CHECK_LATENCY_MS);
    return { verified: this.isCollegeEmail(email) };
  }
}

// Domain check used to give instant feedback in the email forms. It decides
// nothing: the server checks every address itself.
import type { CollegeVerificationService } from "./CollegeVerificationService";

export class DomainCollegeVerificationService implements CollegeVerificationService {
  private readonly domain: string;

  constructor(domain: string) {
    this.domain = domain;
  }

  isCollegeEmail(email: string): boolean {
    return email.trim().toLowerCase().endsWith(`@${this.domain}`);
  }
}

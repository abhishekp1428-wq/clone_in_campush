// PROTOTYPE ONLY: accounts live in this browser's localStorage, passwords included,
// in plain text. This drives the demo login screen; it is not an authentication
// system and must be replaced by a real provider before any real user data exists.
import {
  isRecord,
  parseUserProfile,
  readNumber,
  readString,
} from "@/lib/parse";
import { simulateLatency } from "@/services/latency";
import {
  readStoredJson,
  STORAGE_KEYS,
  writeStoredJson,
} from "@/services/storage";
import type { AccountSummary, UserProfile } from "@/types";
import type { AuthService } from "./AuthService";

const SIGN_IN_LATENCY_MS = 950;

interface StoredAccount extends AccountSummary {
  password: string;
}

function parseStoredAccount(value: unknown): StoredAccount | null {
  if (
    !isRecord(value) ||
    typeof value.email !== "string" ||
    typeof value.password !== "string"
  ) {
    return null;
  }
  return {
    name: readString(value.name),
    email: value.email,
    password: value.password,
    photo: typeof value.photo === "string" ? value.photo : null,
    profile: parseUserProfile(value.profile),
    joined: readNumber(value.joined, 0),
  };
}

function readAccounts(): StoredAccount[] {
  const stored = readStoredJson(STORAGE_KEYS.accounts);
  if (!Array.isArray(stored)) return [];
  return stored
    .map(parseStoredAccount)
    .filter((account): account is StoredAccount => account !== null);
}

const sameEmail = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function toSummary({ password: _password, ...summary }: StoredAccount) {
  return summary;
}

export class LocalAuthService implements AuthService {
  async signIn(email: string, password: string): Promise<AccountSummary | null> {
    await simulateLatency(SIGN_IN_LATENCY_MS);
    const account = readAccounts().find(
      (candidate) =>
        sameEmail(candidate.email, email) && candidate.password === password,
    );
    return account ? toSummary(account) : null;
  }

  saveProfile(email: string, profile: UserProfile): void {
    const accounts = readAccounts();
    const index = accounts.findIndex((candidate) =>
      sameEmail(candidate.email, email),
    );
    const account = accounts[index];
    if (!account) return;
    accounts[index] = { ...account, profile };
    writeStoredJson(STORAGE_KEYS.accounts, accounts);
  }
}

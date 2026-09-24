// PROTOTYPE ONLY: accounts live in this browser's localStorage. This stands in
// for a real account backend and must be replaced by one (behind AuthService)
// before any real user data exists.
import {
  isRecord,
  parseUserProfile,
  readNumber,
  readString,
} from "@/lib/parse";
import { simulateLatency } from "@/services/latency";
import {
  readStoredJson,
  removeStored,
  STORAGE_KEYS,
  writeStoredJson,
} from "@/services/storage";
import type { AccountSummary, UserProfile } from "@/types";
import type { AuthService } from "./AuthService";

const FIND_LATENCY_MS = 500;

// Accounts saved by earlier builds also carry a password; nothing reads it now.
function parseStoredAccount(value: unknown): AccountSummary | null {
  if (!isRecord(value) || typeof value.email !== "string") return null;
  return {
    name: readString(value.name),
    email: value.email,
    photo: typeof value.photo === "string" ? value.photo : null,
    profile: parseUserProfile(value.profile),
    progress: value.progress ?? null,
    joined: readNumber(value.joined, 0),
  };
}

function readAccounts(): AccountSummary[] {
  const stored = readStoredJson(STORAGE_KEYS.accounts);
  if (!Array.isArray(stored)) return [];
  return stored
    .map(parseStoredAccount)
    .filter((account): account is AccountSummary => account !== null);
}

const normalise = (email: string) => email.trim().toLowerCase();
const sameEmail = (a: string, b: string) => normalise(a) === normalise(b);

/** Applies `change` to the account for `email`, if there is one. */
function updateAccount(email: string, change: (account: AccountSummary) => AccountSummary): void {
  const accounts = readAccounts();
  const index = accounts.findIndex((candidate) => sameEmail(candidate.email, email));
  const account = accounts[index];
  if (!account) return;
  accounts[index] = change(account);
  writeStoredJson(STORAGE_KEYS.accounts, accounts);
}

export class LocalAuthService implements AuthService {
  openAccount(email: string, name: string): void {
    const accounts = readAccounts();
    if (accounts.some((candidate) => sameEmail(candidate.email, email))) return;
    accounts.push({
      name,
      email: normalise(email),
      photo: null,
      profile: null,
      progress: null,
      joined: Date.now(),
    });
    writeStoredJson(STORAGE_KEYS.accounts, accounts);
  }

  async findAccount(email: string): Promise<AccountSummary | null> {
    await simulateLatency(FIND_LATENCY_MS);
    return readAccounts().find((candidate) => sameEmail(candidate.email, email)) ?? null;
  }

  saveProfile(email: string, profile: UserProfile): void {
    updateAccount(email, (account) => ({
      ...account,
      name: profile.name || account.name,
      photo: profile.photos[0] ?? account.photo,
      profile,
    }));
  }

  saveProgress(email: string, progress: unknown): void {
    updateAccount(email, (account) => ({ ...account, progress }));
  }

  forgetAll(): void {
    removeStored(STORAGE_KEYS.accounts);
  }
}

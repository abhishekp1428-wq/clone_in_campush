import { CONFESSION_SEEDS } from "@/data/confessions";
import { cleanCustomAnswer } from "@/lib/customAnswers";
import { newId } from "@/lib/ids";
import { isRecord, isString, readList, readNumber, readString, readStringList } from "@/lib/parse";
import type { Confession } from "@/types";
import { simulateLatency } from "../latency";
import { readStoredJson, removeStored, STORAGE_KEYS, tryWriteStoredJson } from "../storage";
import type { ConfessionReportReason, ConfessionService } from "./ConfessionService";

const HOUR_MS = 3_600_000;
const LOAD_MS = 320;
const POST_MS = 260;

interface OwnPost {
  id: string;
  username: string;
  text: string;
  createdAt: number;
}

/** What this device keeps. The seeded wall itself is bundled, not stored. */
interface StoredWall {
  /** When the wall was first opened here; the seeded posts are dated from it. */
  seededAt: number;
  posts: OwnPost[];
  loved: string[];
  hidden: string[];
}

function parseOwnPost(value: unknown): OwnPost | null {
  if (!isRecord(value) || !isString(value.id) || !isString(value.text)) return null;
  return {
    id: value.id,
    username: readString(value.username),
    text: value.text,
    createdAt: readNumber(value.createdAt, 0),
  };
}

function parseWall(value: unknown, now: number): StoredWall {
  if (!isRecord(value)) return { seededAt: now, posts: [], loved: [], hidden: [] };
  return {
    seededAt: readNumber(value.seededAt, now),
    posts: readList(value.posts, parseOwnPost),
    loved: readStringList(value.loved),
    hidden: readStringList(value.hidden),
  };
}

/**
 * The wall on one device: the bundled campus posts plus whatever this person
 * wrote, loved or reported. Read from storage on every call, so resetting the
 * demo (which clears the key) is all it takes to start fresh.
 */
export class LocalConfessionService implements ConfessionService {
  /** Used only while storage can't be written (private mode, full storage). */
  private fallback: StoredWall | null = null;

  private load(): StoredWall {
    const stored = readStoredJson(STORAGE_KEYS.confessions);
    if (stored === undefined && this.fallback) return this.fallback;
    return parseWall(stored, Date.now());
  }

  private save(wall: StoredWall): void {
    this.fallback = tryWriteStoredJson(STORAGE_KEYS.confessions, wall) ? null : wall;
  }

  /** Forgets this device's posts, loves and reports. For "Reset demo" only. */
  reset(): void {
    this.fallback = null;
    removeStored(STORAGE_KEYS.confessions);
  }

  async list(): Promise<Confession[]> {
    await simulateLatency(LOAD_MS);
    const wall = this.load();
    // The first visit dates the seeded posts; keep that so they age naturally.
    this.save(wall);
    const loved = new Set(wall.loved);
    const hidden = new Set(wall.hidden);
    const seeded = CONFESSION_SEEDS.map((seed) => ({
      id: seed.id,
      username: seed.username,
      text: seed.text,
      createdAt: wall.seededAt - seed.hoursAgo * HOUR_MS,
      loves: seed.loves + (loved.has(seed.id) ? 1 : 0),
      lovedByMe: loved.has(seed.id),
      mine: false,
    }));
    const own = wall.posts.map((post) => ({
      ...post,
      loves: loved.has(post.id) ? 1 : 0,
      lovedByMe: loved.has(post.id),
      mine: true,
    }));
    return [...own, ...seeded]
      .filter((confession) => !hidden.has(confession.id))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async post(text: string, username: string): Promise<Confession> {
    await simulateLatency(POST_MS);
    const now = Date.now();
    const post: OwnPost = { id: newId("cf", now), username, text: cleanCustomAnswer(text), createdAt: now };
    const wall = this.load();
    this.save({ ...wall, posts: [post, ...wall.posts] });
    return { ...post, loves: 0, lovedByMe: false, mine: true };
  }

  async toggleLove(id: string): Promise<void> {
    const wall = this.load();
    const loved = wall.loved.includes(id)
      ? wall.loved.filter((value) => value !== id)
      : [...wall.loved, id];
    this.save({ ...wall, loved });
  }

  async remove(id: string): Promise<void> {
    const wall = this.load();
    this.save({ ...wall, posts: wall.posts.filter((post) => post.id !== id) });
  }

  async report(id: string, reason: ConfessionReportReason): Promise<void> {
    // A real build sends `reason` to moderation; here the report stays on the device.
    void reason;
    const wall = this.load();
    if (!wall.hidden.includes(id)) this.save({ ...wall, hidden: [...wall.hidden, id] });
  }
}

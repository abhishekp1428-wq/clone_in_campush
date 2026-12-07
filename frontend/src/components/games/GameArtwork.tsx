import type { CampusGameType } from "@/services";

export function GameArtwork({ type }: { type: CampusGameType }) {
  if (type === "ludo") {
    return (
      <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0 rounded-xl shadow-xs" aria-hidden>
        <rect width="48" height="48" rx="10" fill="#fffaf3" />
        <rect x="3" y="3" width="18" height="18" rx="4" fill="#ef4444" />
        <rect x="27" y="3" width="18" height="18" rx="4" fill="#22c55e" />
        <rect x="3" y="27" width="18" height="18" rx="4" fill="#3b82f6" />
        <rect x="27" y="27" width="18" height="18" rx="4" fill="#eab308" />
        <polygon points="21,21 27,21 24,24" fill="#22c55e" />
        <polygon points="27,21 27,27 24,24" fill="#eab308" />
        <polygon points="21,27 27,27 24,24" fill="#3b82f6" />
        <polygon points="21,21 21,27 24,24" fill="#ef4444" />
        <circle cx="12" cy="12" r="3" fill="#fff" />
        <circle cx="36" cy="12" r="3" fill="#fff" />
        <circle cx="12" cy="36" r="3" fill="#fff" />
        <circle cx="36" cy="36" r="3" fill="#fff" />
      </svg>
    );
  }
  if (type === "chess") {
    return (
      <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0 rounded-xl shadow-xs" aria-hidden>
        <rect width="48" height="48" rx="10" fill="#1e293b" />
        <rect x="6" y="6" width="18" height="18" fill="#f8fafc" />
        <rect x="24" y="24" width="18" height="18" fill="#f8fafc" />
        <rect x="24" y="6" width="18" height="18" fill="#475569" />
        <rect x="6" y="24" width="18" height="18" fill="#475569" />
        <text x="24" y="31" textAnchor="middle" fontSize="22" fill="#f59e0b">
          ♞
        </text>
      </svg>
    );
  }
  if (type === "quiz_battle") {
    return (
      <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0 rounded-xl shadow-xs" aria-hidden>
        <rect width="48" height="48" rx="10" fill="#4c1d95" />
        <path d="M27 8L14 26h9l-2 14 13-18h-9l2-14z" fill="#fbbf24" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0 rounded-xl shadow-xs" aria-hidden>
      <rect width="48" height="48" rx="10" fill="#065f46" />
      <rect x="6" y="13" width="16" height="22" rx="4" fill="#fef3c7" />
      <rect x="26" y="13" width="16" height="22" rx="4" fill="#fde68a" />
      <text x="14" y="29" textAnchor="middle" fontSize="14" fontWeight="800" fill="#064e3b">
        W
      </text>
      <text x="34" y="29" textAnchor="middle" fontSize="14" fontWeight="800" fill="#064e3b">
        B
      </text>
    </svg>
  );
}

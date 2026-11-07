import { cn } from "@/lib/utils";

// Sample "photos" for the Campus section, in the same cut paper as the people.

/** Sunset from a hostel roof: water tanks, the neighbouring block, one kite. */
export function RoofScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" className={cn("block h-full w-full", className)} aria-hidden>
      <rect width="400" height="500" fill="#ff197c" />
      <rect y="210" width="400" height="290" fill="#ff7a4d" />
      <circle cx="262" cy="232" r="84" fill="#fdb81f" />
      <rect y="300" width="400" height="200" fill="#6d1f5e" />
      <path fill="#3b1436" d="M0 300 H72 V254 H150 V286 H214 V236 H300 V272 H400 V500 H0 Z" />
      <path fill="#21071c" d="M0 380 H400 V500 H0 Z" />
      <path fill="#1a0617" d="M66 380 V322 C66 306 128 306 128 322 V380 Z" />
      <rect x="88" y="296" width="18" height="14" fill="#1a0617" />
      <path fill="#1a0617" d="M300 380 V346 H372 V380 Z" />
      <path d="M288 112 l22 -24 l22 24 l-22 26 Z" fill="#fff1ec" />
      <path d="M310 138 C300 170 330 186 318 216" fill="none" stroke="#fff1ec" strokeWidth="2.5" />
    </svg>
  );
}

/** Cutting chai on a ledge. */
export function ChaiScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" className={cn("block h-full w-full", className)} aria-hidden>
      <rect width="400" height="500" fill="#0f4a4b" />
      <circle cx="96" cy="120" r="150" fill="#fdb81f" />
      <rect y="360" width="400" height="140" fill="#fff1ec" />
      <path d="M142 186 H258 L240 372 C238 384 162 384 160 372 Z" fill="#fff1ec" fillOpacity="0.45" />
      <path d="M150 248 H250 L240 372 C238 384 162 384 160 372 Z" fill="#b5651d" />
      <path d="M152 262 H248 M155 296 H245 M158 330 H242" stroke="#8e4b12" strokeWidth="5" />
      <path d="M186 158 C170 132 206 118 190 90 M222 160 C206 134 242 120 226 92" fill="none" stroke="#fff1ec" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

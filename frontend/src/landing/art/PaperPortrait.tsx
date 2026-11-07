import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// The people on this page are made up, so they're drawn, not photographed: cut
// paper on flat colour. Nobody can mistake one for a real student, a portrait
// weighs less than a thumbnail, and it scales to any screen. Everything is
// authored on a 300×400 sheet, facing right.

const INK = "#21071c";
const DARK = "#1a0617";
const RANI = "#ff197c";
const MARIGOLD = "#fdb81f";
const BLUSH = "#fff1ec";
const TEAL = "#0f4a4b";
const PLUM = "#3b1436";

/** A softer profile: forehead, nose, lips, chin, then under the jaw and over the skull. */
const FACE_SOFT =
  "M196 92 C210 104 216 122 214 138 C213 143 212 147 214 151 C219 162 228 174 235 184 C238 189 235 195 227 196 C222 196 219 198 219 202 C222 206 225 208 224 212 C220 213 217 214 216 215 C220 218 221 222 218 226 C214 229 213 232 214 237 C216 247 209 257 196 259 C180 261 162 252 150 244 C128 226 118 190 122 150 C126 112 164 74 196 92 Z";
/** A stronger brow and jaw. */
const FACE_STRONG =
  "M198 90 C213 100 220 120 218 136 C217 142 215 146 218 151 C224 162 232 172 239 183 C242 189 238 195 229 195 C224 195 221 197 222 201 C226 205 227 208 226 212 C223 213 220 214 219 215 C223 218 224 223 220 227 C216 230 216 234 217 240 C219 252 212 263 197 266 C178 268 160 258 150 248 C126 228 116 190 120 150 C124 110 166 72 198 90 Z";

const NECK_SOFT = "M150 226 C150 262 148 296 128 340 L236 344 C208 300 198 274 200 252 Z";
const NECK_STRONG = "M150 226 C150 262 150 296 124 344 L244 346 C212 302 200 276 202 256 Z";

/** Shoulders, wide enough to sit under the neck with room to spare. */
const SHOULDERS =
  "M44 400 C50 362 84 336 132 316 C158 332 198 340 230 324 C268 338 296 366 304 400 Z";

function Brow({ strong, ink = INK }: { strong?: boolean; ink?: string }) {
  return strong ? (
    <path d="M214 138 q9 -3 15 2" fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
  ) : (
    <path d="M207 139 q10 -4 18 2" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" />
  );
}

function Eye({ strong, ink = INK }: { strong?: boolean; ink?: string }) {
  return (
    <path
      d={strong ? "M216 152 q6 3 12 1" : "M211 151 q6 3 13 1"}
      fill="none"
      stroke={ink}
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  );
}

interface Sheet {
  ground: ReactNode;
  /** Behind the head. */
  back?: ReactNode;
  neck: { path: string; fill: string };
  face: { path: string; fill: string };
  /** Over the face. */
  front: ReactNode;
  shoulders: ReactNode;
  /** Drawn last, with no paper shadow: features, glasses, jewellery. */
  details: ReactNode;
}

export type SampleId = "kavya" | "shashank" | "meher" | "arjun" | "zoya" | "harman";

const SHEETS: Record<SampleId, Sheet> = {
  kavya: {
    ground: (
      <>
        <rect width="300" height="400" fill={RANI} />
        <circle cx="150" cy="178" r="136" fill={MARIGOLD} />
      </>
    ),
    back: (
      <path
        fill={INK}
        d="M196 70 C146 46 84 78 76 150 C70 204 92 240 74 290 C62 326 40 346 30 400 L190 400 C176 360 182 310 170 262 C158 214 150 170 196 70 Z"
      />
    ),
    neck: { path: NECK_SOFT, fill: "#c97f54" },
    face: { path: FACE_SOFT, fill: "#d99265" },
    front: (
      <path
        fill={INK}
        d="M212 112 C196 96 176 92 158 100 C142 108 136 130 142 152 C148 176 144 196 128 214 C104 196 96 160 104 124 C114 80 176 58 212 112 Z"
      />
    ),
    shoulders: <path fill={BLUSH} d={SHOULDERS} />,
    details: (
      <>
        <Brow />
        <Eye />
        <circle cx="146" cy="214" r="11" fill="none" stroke={MARIGOLD} strokeWidth="4.5" />
      </>
    ),
  },
  shashank: {
    ground: (
      <>
        <rect width="300" height="400" fill={MARIGOLD} />
        <rect y="250" width="300" height="150" fill={RANI} />
      </>
    ),
    neck: { path: NECK_STRONG, fill: "#a9663f" },
    face: { path: FACE_STRONG, fill: "#bb7a4e" },
    front: (
      <path
        fill={INK}
        d="M226 124 C232 96 214 62 170 58 C118 54 88 96 96 150 C100 180 112 204 130 220 C136 196 136 176 150 164 C150 148 158 136 172 134 C188 126 210 132 226 124 Z"
      />
    ),
    shoulders: (
      <>
        <path fill={INK} d={SHOULDERS} />
        <path fill={BLUSH} d="M146 324 C168 336 198 340 224 330 L204 362 Z" />
      </>
    ),
    details: (
      <>
        <circle cx="204" cy="156" r="19" fill={BLUSH} fillOpacity="0.28" stroke={INK} strokeWidth="4.5" />
        <path d="M185 152 L150 146" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
        <Brow strong />
      </>
    ),
  },
  meher: {
    ground: (
      <>
        <rect width="300" height="400" fill={PLUM} />
        <circle cx="212" cy="120" r="86" fill={RANI} />
      </>
    ),
    back: <circle cx="136" cy="62" r="38" fill={DARK} />,
    neck: { path: NECK_SOFT, fill: "#8d5233" },
    face: { path: FACE_SOFT, fill: "#a0623d" },
    front: (
      <path
        fill={DARK}
        d="M216 116 C200 86 150 74 118 104 C98 124 100 176 124 216 C138 196 134 170 146 150 C158 128 186 116 216 116 Z"
      />
    ),
    shoulders: <path fill={MARIGOLD} d={SHOULDERS} />,
    details: (
      <>
        <Brow ink={DARK} />
        <Eye ink={DARK} />
        <circle cx="146" cy="228" r="7" fill={BLUSH} />
      </>
    ),
  },
  arjun: {
    ground: (
      <>
        <rect width="300" height="400" fill={TEAL} />
        <circle cx="70" cy="330" r="170" fill={MARIGOLD} />
      </>
    ),
    neck: { path: NECK_STRONG, fill: "#7d4a2c" },
    face: { path: FACE_STRONG, fill: "#8f5835" },
    front: (
      <>
        <path
          fill={DARK}
          d="M218 214 C222 222 223 228 218 232 C218 240 220 250 216 258 C206 270 178 268 158 256 C148 246 142 232 146 212 C158 220 176 224 192 214 C200 208 210 210 218 214 Z"
        />
        <path
          fill={DARK}
          d="M222 118 C236 104 222 74 196 76 C188 52 150 50 136 68 C112 58 86 80 94 106 C72 118 74 152 94 162 C86 186 106 208 126 204 C138 196 136 172 150 160 C150 142 170 136 182 128 C196 134 212 130 222 118 Z"
        />
      </>
    ),
    shoulders: <path fill={RANI} d={SHOULDERS} />,
    details: (
      <>
        <Brow strong ink={DARK} />
        <Eye strong ink={DARK} />
      </>
    ),
  },
  zoya: {
    ground: (
      <>
        <rect width="300" height="400" fill={BLUSH} />
        <rect width="300" height="150" fill={RANI} />
      </>
    ),
    back: (
      <path
        fill={TEAL}
        d="M204 66 C150 40 84 74 78 150 C74 208 88 262 78 318 L204 326 C196 288 196 268 200 252 L150 180 Z"
      />
    ),
    neck: { path: NECK_SOFT, fill: "#b9754a" },
    face: { path: FACE_SOFT, fill: "#cb8759" },
    front: (
      <path
        fill={TEAL}
        d="M214 120 C198 92 176 86 156 92 C126 102 116 160 126 214 C132 240 146 262 170 282 C184 292 196 288 202 276 C190 268 176 256 164 236 C150 214 146 180 158 150 C170 124 196 124 214 120 Z"
      />
    ),
    shoulders: <path fill={INK} d={SHOULDERS} />,
    details: (
      <>
        <Brow />
        <Eye />
      </>
    ),
  },
  harman: {
    ground: (
      <>
        <rect width="300" height="400" fill={RANI} />
        <rect x="170" width="130" height="400" fill={INK} />
      </>
    ),
    neck: { path: NECK_STRONG, fill: "#a9663f" },
    face: { path: FACE_STRONG, fill: "#bb7a4e" },
    front: (
      <>
        <path
          fill={DARK}
          d="M219 206 C224 216 224 226 220 232 C222 244 222 262 212 276 C194 292 164 280 152 262 C142 246 138 226 142 200 C156 214 178 222 194 212 C204 204 212 204 219 206 Z"
        />
        <path
          fill={MARIGOLD}
          d="M226 118 C236 84 204 40 150 42 C100 44 74 92 92 142 C100 164 116 182 134 192 C134 168 142 148 160 138 C182 126 206 130 226 118 Z"
        />
        <path
          fill="none"
          stroke="#e39a12"
          strokeWidth="4"
          strokeLinecap="round"
          d="M214 112 C186 84 134 82 100 112 M204 84 C174 66 132 68 104 88 M226 118 C192 110 158 118 134 154"
        />
      </>
    ),
    shoulders: <path fill={BLUSH} d={SHOULDERS} />,
    details: (
      <>
        <Brow strong ink={DARK} />
        <Eye strong ink={DARK} />
      </>
    ),
  },
};

interface PaperPortraitProps {
  person: SampleId;
  /** Face left instead of right. */
  flip?: boolean;
  /** Read aloud, always saying this is a drawing of a sample person. */
  label?: string;
  className?: string;
}

/** One sample person, in cut paper. Fills its box and crops like a photo would. */
export function PaperPortrait({ person, flip = false, label, className }: PaperPortraitProps) {
  const lift = useId();
  const sheet = SHEETS[person];
  const layer = `url(#${lift})`;
  return (
    <svg
      viewBox="0 0 300 400"
      preserveAspectRatio="xMidYMin slice"
      className={cn("block h-full w-full", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <defs>
        <filter id={lift} x="-12%" y="-12%" width="130%" height="130%">
          <feDropShadow dx="2" dy="4" stdDeviation="3.5" floodColor={INK} floodOpacity="0.32" />
        </filter>
      </defs>
      <g transform={flip ? "matrix(-1 0 0 1 300 0)" : undefined}>
        {sheet.ground}
        {sheet.back && <g filter={layer}>{sheet.back}</g>}
        <g filter={layer}>
          <path d={sheet.neck.path} fill={sheet.neck.fill} />
          <path d={sheet.face.path} fill={sheet.face.fill} />
        </g>
        <g filter={layer}>{sheet.front}</g>
        <g filter={layer}>{sheet.shoulders}</g>
        {sheet.details}
      </g>
    </svg>
  );
}

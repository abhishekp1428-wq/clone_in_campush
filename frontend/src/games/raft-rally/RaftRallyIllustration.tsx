export function RaftRallyIllustration({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <path d="M12 18 C25 27 17 39 10 47 C24 57 24 69 14 79" stroke="#5EEAD4" strokeWidth="8" strokeLinecap="round" opacity=".85" />
      <path d="M84 12 C70 22 78 36 86 44 C72 56 72 69 82 83" stroke="#0D8990" strokeWidth="8" strokeLinecap="round" />
      <path d="M13 48 H82" stroke="#A7FFF0" strokeWidth="2" strokeDasharray="4 5" opacity=".7" />
      <path d="M19 54 L76 54 L68 76 Q48 86 27 76 Z" fill="#F4C889" stroke="#6D422D" strokeWidth="3" />
      <path d="M30 54 L34 78 M46 54 L47 82 M62 54 L59 79" stroke="#9A613E" strokeWidth="3" />
      <circle cx="34" cy="44" r="8" fill="#FF85BE" stroke="#5A214A" strokeWidth="2" />
      <circle cx="49" cy="39" r="8" fill="#FBBF24" stroke="#6D4B1D" strokeWidth="2" />
      <circle cx="64" cy="44" r="8" fill="#5EEAD4" stroke="#145B55" strokeWidth="2" />
      <path d="M30 42 H37 M46 37 H52 M61 42 H67" stroke="#190819" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M24 29 L28 20 M72 30 L68 20" stroke="#FFF1F5" strokeWidth="3" strokeLinecap="round" />
      <path d="M45 13 L48 7 L51 13 L57 16 L51 19 L48 25 L45 19 L39 16 Z" fill="#FBBF24" />
    </svg>
  );
}

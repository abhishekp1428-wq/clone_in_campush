import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ctaClasses, type CtaSize, type CtaTone } from "./cta";

interface CtaLinkProps {
  children: ReactNode;
  /** A page on this site, or `#section` on this page. */
  to: string;
  tone?: CtaTone;
  size?: CtaSize;
  arrow?: boolean;
  className?: string;
}

/**
 * The page's links. Site pages navigate in place; `#anchors` scroll to a section.
 * The arrow slides a touch further on hover.
 */
export function CtaLink({ children, to, tone, size, arrow = true, className }: CtaLinkProps) {
  const classes = ctaClasses(tone, size, className);
  const content = (
    <>
      {children}
      {arrow && (
        <ArrowRight
          className="h-[1.1em] w-[1.1em] transition-transform duration-300 ease-out group-hover:translate-x-1"
          aria-hidden
        />
      )}
    </>
  );
  return to.startsWith("#") ? (
    <a href={to} className={classes}>
      {content}
    </a>
  ) : (
    <Link to={to} className={classes}>
      {content}
    </Link>
  );
}

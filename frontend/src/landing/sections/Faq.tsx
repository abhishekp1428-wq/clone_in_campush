import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { COLLEGE_EMAIL_DOMAIN } from "@/config/campus";
import { cn } from "@/lib/utils";
import { CONTAINER, FIELD, TYPE } from "../tokens";

const FAQS = [
  {
    q: "Who can join?",
    a: `Students aged 18 and over with a college email. We're starting with one campus (addresses ending in @${COLLEGE_EMAIL_DOMAIN}), and more will follow.`,
  },
  {
    q: "Is it only for dating?",
    a: "No, it's a social app and a dating app. Campus and Confessions have no matching in them at all. In Discover you say what you're here for: something real, a slow burn, friends first, a study buddy, or just exploring.",
  },
  {
    q: "Will people I know see me?",
    a: "Yes, it's your campus, so that's the point. Your red flags and birthday stay private, you can block anyone, and Incognito in Settings keeps you out of Discover for everyone except people you've already liked.",
  },
  {
    q: "What does someone see when I like them?",
    a: "You appear at the top of their Matches, among the people who like them. If they like you back, it's a match. If you pass on someone, they're never told.",
  },
  {
    q: "Are Confessions really anonymous?",
    a: "To other students, yes: no name and no username. The app keeps who wrote each one so it can deal with reports, and posts that tag someone or include contact details are held back.",
  },
  {
    q: "Can I use it in a browser?",
    a: "Not in a browser tab. Campus Crush runs as an app on your phone, and that's where you join and log in. On Android, download it, or add this site to your home screen and your phone installs it as an app. On iPhone, add it to your home screen from Safari the same way.",
  },
] as const;

export function Faq() {
  const f = FIELD.board;
  return (
    <section aria-labelledby="faq-title" className={cn(f.bg, "pb-20 sm:pb-28 lg:pb-36")}>
      <div className={cn(CONTAINER, "grid grid-cols-1 gap-8 border-t border-border pt-16 sm:pt-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20")}>
        <div>
          <h2 id="faq-title" className={TYPE.h2}>
            Fair questions.
          </h2>
          <p className={cn(TYPE.body, f.muted, "mt-4")}>
            More in{" "}
            <Link to={ROUTES.help} className="font-semibold text-foreground underline underline-offset-4">
              Help
            </Link>{" "}
            and the{" "}
            <Link to={ROUTES.privacy} className="font-semibold text-foreground underline underline-offset-4">
              Privacy notice
            </Link>
            .
          </p>
        </div>
        <div className="border-t border-border">
          {FAQS.map((item) => (
            <details key={item.q} className="group border-b border-border">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[1.2rem] font-semibold leading-snug outline-none focus-visible:text-primary-ink [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus className="h-5 w-5 shrink-0 text-primary-ink transition-transform duration-200 group-open:rotate-45" aria-hidden />
              </summary>
              <p className={cn(TYPE.body, f.muted, "max-w-[36em] pb-5")}>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

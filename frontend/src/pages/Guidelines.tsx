import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/** How everyone on Campus Crush is expected to treat each other. */
export default function Guidelines() {
  return (
    <DocumentPage
      title="Community guidelines"
      intro="Campus Crush works because everyone here is a real student, treating other students well. These apply everywhere: profiles, Duos, chats and Campus."
    >
      <DocSection title="Be real">
        <p>
          Use your own name and your own photos, and keep one account. Campus Crush is for
          students aged 18 and over, verified by their campus email address and college card.
        </p>
      </DocSection>

      <DocSection title="Be kind">
        <p>
          No harassment, hate, threats, or pressure of any kind. Flirting is welcome; being
          persistent after someone isn't interested isn't. Take "no", or no reply, as an answer.
        </p>
      </DocSection>

      <DocSection title="Respect privacy">
        <p>
          What happens in a Duo stays in the Duo. Don't share screenshots of someone's profile or
          your conversations, and never post someone else's contact details or personal
          information.
        </p>
      </DocSection>

      <DocSection title="Keep it safe">
        <p>
          No nudity or sexual content in photos or posts, no selling or asking for money, and
          nothing illegal. Anything that sexualises, exploits or endangers a child is banned
          outright: the account is removed for good and we report it to the authorities. See our{" "}
          <Link to={ROUTES.childSafety} className={linkClass}>
            Child safety standards
          </Link>
          .
        </p>
      </DocSection>

      <DocSection title="Report, block, move on">
        <p>
          If someone breaks these guidelines, report them from their profile or from the post. If
          you just don't want to see someone, block them: they leave your Discover and any Duo
          ends.
        </p>
        <p>
          Questions? See{" "}
          <Link to={ROUTES.help} className={linkClass}>
            Help &amp; FAQs
          </Link>{" "}
          and{" "}
          <Link to={ROUTES.privacy} className={linkClass}>
            Privacy
          </Link>
          .
        </p>
      </DocSection>
    </DocumentPage>
  );
}

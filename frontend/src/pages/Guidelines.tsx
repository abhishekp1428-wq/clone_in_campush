import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";

const linkClass = "font-semibold text-primary-ink underline underline-offset-2";

/** How everyone on Campus Crush is expected to treat each other. */
export default function Guidelines() {
  return (
    <DocumentPage
      title="Community guidelines"
      intro="Campus Crush works because everyone here is a real student, treating other students well. These apply everywhere: profiles, Duos, conversations and Confessions."
    >
      <DocSection title="Be real">
        <p>
          Use your own name and your own photos, and keep one account. Campus Crush is for
          students aged 18 and over with a verified college email.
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

      <DocSection title="Confessions">
        <p>
          Keep confessions about your own life. Don't name, tag or hint at who someone is — posts
          that tag an @handle or include an email address or phone number are held back
          automatically. Report anything that singles someone out.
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

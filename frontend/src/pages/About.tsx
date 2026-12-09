import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { COLLEGE_EMAIL_DOMAIN, COLLEGE_NAME } from "@/config/campus";
import {
  CONTACT_EMAIL,
  FOUNDERS,
  OPERATOR,
  OPERATOR_SITE,
  OPERATOR_STATUS,
  PARTNERSHIPS_EMAIL,
} from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/** What Campus Crush is and who makes it. */
export default function About() {
  return (
    <DocumentPage
      title="About Campus Crush"
      intro={`Campus Crush is the social and dating app for your own college, made by ${OPERATOR}.`}
    >
      <DocSection title="What it is">
        <p>
          A place for students of one campus to make friends, find someone, and do something
          together. Everyone on it is a verified student of that campus and 18 or older. You can
          like profiles, match into a Duo (a private space for the two of you, with games, music,
          films and your conversation), and share posts on Campus with everyone at your college.
        </p>
        <p>
          Today it's open to students of {COLLEGE_NAME}, who join with their @{COLLEGE_EMAIL_DOMAIN}{" "}
          address. Joining is free; paid plans add swaps and messages.
        </p>
      </DocSection>

      <DocSection title="How we keep it real">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You can only join with the email address your college gives you.</li>
          <li>A live check with your camera shows that a real person is joining.</li>
          <li>Your college ID or library card shows you're a current student and 18 or older.</li>
          <li>Anyone can report or block anyone, and reports are reviewed by people.</li>
        </ul>
        <p>
          How we handle what this needs is in the{" "}
          <Link to={ROUTES.privacy} className={linkClass}>
            Privacy policy
          </Link>
          , and how we protect young people is in{" "}
          <Link to={ROUTES.childSafety} className={linkClass}>
            Child safety
          </Link>
          .
        </p>
      </DocSection>

      <DocSection title="Who makes it">
        <p>
          {OPERATOR} (Six Seven Socials) is {OPERATOR_STATUS}. It's run by its founders:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          {FOUNDERS.map((person) => (
            <li key={person.name}>
              <span className="font-semibold text-foreground">{person.name}</span>, {person.role}
            </li>
          ))}
        </ul>
        <p>
          More about us is at{" "}
          <a href={OPERATOR_SITE} className={linkClass}>
            sixsevnsocials.com
          </a>
          .
        </p>
      </DocSection>

      <DocSection title="Get in touch">
        <p>
          Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
          . Complaints, safety and your data are on the{" "}
          <Link to={ROUTES.contact} className={linkClass}>
            Contact page
          </Link>
          .
        </p>
        <p>
          For partnerships and business:{" "}
          <a href={`mailto:${PARTNERSHIPS_EMAIL}`} className={linkClass}>
            {PARTNERSHIPS_EMAIL}
          </a>
          .
        </p>
      </DocSection>
    </DocumentPage>
  );
}

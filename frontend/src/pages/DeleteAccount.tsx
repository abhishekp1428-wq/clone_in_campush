import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { CONTACT_EMAIL, OPERATOR } from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

const MAIL = `mailto:${CONTACT_EMAIL}?subject=Delete%20my%20account`;

/**
 * How to delete a Campus Crush account, in the app or without it. Google Play
 * requires a web page anyone can open, so a student who has lost their phone or
 * uninstalled the app can still ask.
 */
export default function DeleteAccount() {
  return (
    <DocumentPage
      title="Delete your account"
      intro={`How to delete your Campus Crush account and everything in it, with or without the app. Campus Crush is made by ${OPERATOR}.`}
    >
      <DocSection title="In the app">
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>Open Campus Crush and go to Settings.</li>
          <li>Tap Delete account.</li>
          <li>Type DELETE to confirm.</li>
        </ol>
        <p>You're signed out on every device at once, and nobody can see your profile any more.</p>
      </DocSection>

      <DocSection title="Without the app">
        <p>
          Email{" "}
          <a href={MAIL} className={linkClass}>
            {CONTACT_EMAIL}
          </a>{" "}
          from the email address you use on Campus Crush, with "Delete my account" in the
          subject. It has to come from that address, so nobody can delete someone else's account.
          We delete it within 3 working days and write back to say it's done.
        </p>
      </DocSection>

      <DocSection title="What happens next">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            For 30 days your account is hidden from everyone but kept, in case you change your
            mind: logging in again before then brings it all back.
          </li>
          <li>
            After 30 days it's erased for good: your account, profile, photos, likes, matches,
            Duos and messages, Campus posts, your plan and bonus swaps, what your college card
            said, and your face reference.
          </li>
          <li>A paid plan ends with the account and isn't refunded.</li>
        </ul>
      </DocSection>

      <DocSection title="What we keep, and why">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Payment records, without your name or email: Indian accounting and tax law requires us
            to keep them, for up to 8 years.
          </li>
          <li>
            Moderation decisions, without your name: so a ban can't be undone by deleting and
            joining again.
          </li>
          <li>
            A one-way scramble of your email, for 30 days after erasing. It can't be turned back
            into the address; it only stops the same address claiming a friend's invite bonus
            twice. You can join again at any time.
          </li>
          <li>Database backups, which are deleted on their own within 14 days.</li>
        </ul>
        <p>
          The full details are in the{" "}
          <Link to={ROUTES.privacy} className={linkClass}>
            Privacy policy
          </Link>
          .
        </p>
      </DocSection>

      <DocSection title="Only some of your data">
        <p>
          You can change or remove anything on your profile, including photos, in Profile → Edit
          profile, without deleting your account. For anything else, write to us at the same
          address.
        </p>
      </DocSection>
    </DocumentPage>
  );
}

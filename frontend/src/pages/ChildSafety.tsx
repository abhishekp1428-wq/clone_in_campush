import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { CHILD_SAFETY_CONTACT, CONTACT_EMAIL, LEGAL_UPDATED, OPERATOR } from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/**
 * Campus Crush's child safety standards. Google Play requires social and dating
 * apps to publish these: a public page that prohibits child sexual abuse and
 * exploitation, names the app and its maker, and gives a contact.
 */
export default function ChildSafety() {
  return (
    <DocumentPage
      title="Child safety standards"
      intro={`Campus Crush, made by ${OPERATOR}, is for adults only and has zero tolerance for child sexual abuse and exploitation. Last updated ${LEGAL_UPDATED}.`}
    >
      <DocSection title="Our standard">
        <p>
          Child sexual abuse and exploitation (CSAE) is forbidden on Campus Crush, everywhere: in
          profiles, photos, Duos, chats and Campus posts. That includes:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Child sexual abuse material (CSAM): any image, video, drawing or text that shows or
            describes a child sexually, real or generated.
          </li>
          <li>Grooming: befriending a child, or someone who seems to be one, for sexual purposes.</li>
          <li>Sexualising children in any way, including in jokes, comments or fiction.</li>
          <li>Sextortion, or trafficking anyone under 18.</li>
          <li>Asking for, offering, sharing or linking to any of the above.</li>
        </ul>
        <p>
          Anyone who breaks this is banned at once and for good, and we report them as the law
          requires. It's part of our{" "}
          <Link to={ROUTES.terms} className={linkClass}>
            Terms of use
          </Link>{" "}
          and{" "}
          <Link to={ROUTES.guidelines} className={linkClass}>
            Community guidelines
          </Link>
          .
        </p>
      </DocSection>

      <DocSection title="Adults only">
        <p>Campus Crush is only for people 18 and older, and it checks:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You can only join with the email address your college gives you.</li>
          <li>A live check with the camera shows a real person is joining.</li>
          <li>
            Your college ID or library card has to show you're 18 or older. Without it, you can't
            use the app.
          </li>
          <li>Every profile photo is checked automatically for content our rules don't allow.</li>
        </ul>
        <p>
          If we learn that someone under 18 has joined anyway, we remove their account.
        </p>
      </DocSection>

      <DocSection title="How to report">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            In the app: report the profile, post or message. Reports are reviewed by people, and
            the person you report isn't told who reported them.
          </li>
          <li>
            By email, at any time:{" "}
            <a href={`mailto:${CONTACT_EMAIL}?subject=Child%20safety`} className={linkClass}>
              {CONTACT_EMAIL}
            </a>{" "}
            with "Child safety" in the subject. You don't need an account.
          </li>
          <li>
            If a child is in danger right now, call 112. You can also report to the police
            through India's National Cyber Crime Reporting Portal, cybercrime.gov.in, or by
            calling 1930. Childline is 1098.
          </li>
        </ul>
        <p>Never send us the material itself: describe where it is, and we'll find it.</p>
      </DocSection>

      <DocSection title="What we do">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>We act on every child safety report first, ahead of anything else.</li>
          <li>We remove the content and ban the account, and anyone who helped share it.</li>
          <li>
            We report child sexual abuse material and exploitation to the authorities, as India's
            POCSO Act and IT Rules require: the police, through the National Cyber Crime Reporting
            Portal, and, where it applies, the National Center for Missing &amp; Exploited Children
            (NCMEC).
          </li>
          <li>We keep what investigators need for as long as the law requires, and give it to them.</li>
          <li>We cooperate fully with the police and with any lawful request.</li>
        </ul>
      </DocSection>

      <DocSection title="Child safety contact">
        <p>
          Our designated contact for child safety, for anyone including Google Play and the
          authorities, is {CHILD_SAFETY_CONTACT}:{" "}
          <a href={`mailto:${CONTACT_EMAIL}?subject=Child%20safety`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </DocSection>
    </DocumentPage>
  );
}

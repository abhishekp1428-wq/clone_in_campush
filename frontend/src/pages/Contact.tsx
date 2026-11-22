import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { CONTACT_EMAIL, OPERATOR, OPERATOR_SITE } from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/** How to reach the people behind Campus Crush, and how complaints are handled. */
export default function Contact() {
  return (
    <DocumentPage
      title="Contact us"
      intro={`Campus Crush is made by ${OPERATOR}. Write to us about anything: your account, a payment, safety, or your data.`}
    >
      <DocSection title="Email">
        <p>
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
        </p>
        <p>
          Write from the email you use on Campus Crush, so we know it's you. For a payment, include
          the Payment ID from your confirmation email. Please never send your sign-in code: we will
          never ask for it.
        </p>
        <p>
          Website: campuscrush.cc. {OPERATOR}:{" "}
          <a href={OPERATOR_SITE} className={linkClass}>
            sixsevnsocials.com
          </a>
          .
        </p>
      </DocSection>

      <DocSection title="Complaints and the Grievance Officer">
        <p>
          For a complaint about content, another student, your data or how Campus Crush handled
          something, write to the Grievance Officer at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>{" "}
          with "Grievance" in the subject. We acknowledge every complaint within 24 hours and
          resolve it within 15 days. Content that shares someone's intimate images without consent
          is removed within 24 hours of a report.
        </p>
        <p>
          If you're not satisfied with how we handled a complaint about your personal data, you can
          go to the Data Protection Board of India.
        </p>
      </DocSection>

      <DocSection title="Faster in the app">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Report or block someone from their profile, or from a Duo's settings.</li>
          <li>Delete your account in Settings.</li>
          <li>
            Answers to most questions are in{" "}
            <Link to={ROUTES.help} className={linkClass}>
              Help
            </Link>
            .
          </li>
        </ul>
      </DocSection>

      <DocSection title="In an emergency">
        <p>If you or someone else is in danger, call 112 first.</p>
      </DocSection>
    </DocumentPage>
  );
}

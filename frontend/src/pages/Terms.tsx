import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { PLANS, SWAP_PACKS } from "@/config/plans";
import {
  CONTACT_EMAIL,
  COURTS,
  GRIEVANCE_OFFICERS,
  LEGAL_UPDATED,
  OPERATOR,
  OPERATOR_STATUS,
} from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/** The terms of using Campus Crush. Prices come from the plan list itself. */
export default function Terms() {
  const paid = PLANS.filter((plan) => plan.id !== "free");
  return (
    <DocumentPage
      title="Terms of use"
      intro={`The agreement between you and ${OPERATOR} (${OPERATOR_STATUS}), who make Campus Crush. Last updated ${LEGAL_UPDATED}.`}
    >
      <DocSection title="The agreement">
        <p>
          By joining or using Campus Crush (the app and campuscrush.cc) you agree to these terms,
          our{" "}
          <Link to={ROUTES.privacy} className={linkClass}>
            Privacy policy
          </Link>{" "}
          and the{" "}
          <Link to={ROUTES.guidelines} className={linkClass}>
            Community guidelines
          </Link>
          . If you don't agree, please don't use Campus Crush.
        </p>
      </DocSection>

      <DocSection title="Who can join">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You're 18 or older.</li>
          <li>You're a current student at a college Campus Crush supports, with its email.</li>
          <li>You're a real person: you pass the live check and the check of your college ID or library card.</li>
          <li>You have one account, with true details about yourself.</li>
          <li>We haven't removed you from Campus Crush before.</li>
        </ul>
      </DocSection>

      <DocSection title="Your account">
        <p>
          Keep your email account secure: anyone who can read that inbox can sign in as you.
          Tell us at once if you think someone else has used your account. You're responsible for
          what happens on it.
        </p>
      </DocSection>

      <DocSection title="How to behave">
        <p>
          Treat everyone with respect, on Campus Crush and when you meet. Never harass, threaten or
          shame anyone; pretend to be someone else; share sexual content or anyone's private
          details; ask for or offer money; spam or advertise; or copy, scrape or try to break into
          the app. Never try to cheat the swaps, bonus swaps, invites or payments. The{" "}
          <Link to={ROUTES.guidelines} className={linkClass}>
            Community guidelines
          </Link>{" "}
          say this in full.
        </p>
        <p>
          Anything that sexualises, exploits or endangers a child is banned outright, and we report
          it to the authorities. Our{" "}
          <Link to={ROUTES.childSafety} className={linkClass}>
            Child safety standards
          </Link>{" "}
          say what that covers and what we do.
        </p>
      </DocSection>

      <DocSection title="What you post">
        <p>
          What you put on Campus Crush stays yours. You let us store it and show it to other
          students in the app as the app describes, and nowhere else. You promise you have the
          right to post it. We can remove anything that breaks these terms or the guidelines.
        </p>
      </DocSection>

      <DocSection title="Safety and moderation">
        <p>
          You can report or block anyone. We review reports and may warn, suspend or ban an
          account, or remove content, to keep people safe. Campus Crush checks that people are
          real students, but can't vouch for anyone's behaviour: meet in public, tell a friend
          where you're going, and leave if something feels wrong. In an emergency, call 112.
        </p>
      </DocSection>

      <DocSection title="Paid plans and swaps">
        <ul className="list-disc space-y-1.5 pl-5">
          {paid.map((plan) => (
            <li key={plan.id}>
              <span className="font-semibold text-foreground">{plan.name}</span>: {plan.price},{" "}
              {plan.quota}, for {plan.period === "week" ? "7" : "30"} days.
            </li>
          ))}
          <li>
            <span className="font-semibold text-foreground">Extra swaps</span>:{" "}
            {SWAP_PACKS.map((pack) => `${pack.swaps} for ${pack.price}`).join(", ")}, which never
            expire.
          </li>
        </ul>
        <p>
          Each is one payment, made in the Android app through Google Play, so Google Play's own
          terms apply to the payment too. Nothing renews by itself, and the price Google Play shows
          before you pay is what you pay. Plans and swaps give what the app says they give, and can
          change for future purchases. Purchases are covered by our{" "}
          <Link to={ROUTES.refunds} className={linkClass}>
            Cancellation and refund policy
          </Link>
          .
        </p>
      </DocSection>

      <DocSection title="Bonus swaps and invites">
        <p>
          Bonus swaps (for an approved college ID, invites and streaks) have no cash value and
          can't be sold, transferred or exchanged. We can withdraw bonus swaps, or stop someone's
          invites, that were gained by cheating, such as fake or duplicate accounts.
        </p>
      </DocSection>

      <DocSection title="Ending your account">
        <p>
          You can delete your account at any time in Settings, or by email as{" "}
          <Link to={ROUTES.deleteAccount} className={linkClass}>
            Delete your account
          </Link>{" "}
          explains. It's hidden at once and kept for 30
          days, so logging in again before then restores it; after that it's erased. We can
          suspend or close an account that breaks these terms. A closed or erased account loses its
          plan and bonus swaps.
        </p>
      </DocSection>

      <DocSection title="What we can't promise">
        <p>
          Campus Crush is provided as it is. We work hard to keep it running and safe, but we
          can't promise it will always be available or free of errors, or that you'll find a
          match. We aren't responsible for what other students do, on or off the app.
        </p>
        <p>
          As far as the law allows, our total responsibility to you for anything to do with Campus
          Crush is limited to what you paid us in the three months before the problem arose.
          Nothing here limits rights the law gives you that can't be limited.
        </p>
      </DocSection>

      <DocSection title="Changes">
        <p>
          We may update these terms. If a change matters, we'll say so in the app before it takes
          effect. Using Campus Crush after that means you accept the new terms.
        </p>
      </DocSection>

      <DocSection title="Law and disputes">
        <p>
          These terms are governed by the laws of India. Please write to us first: most problems
          are solved that way. Any dispute goes to the courts at {COURTS}.
        </p>
      </DocSection>

      <DocSection title="Contact">
        <p>
          {OPERATOR}:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
          . Our Grievance Officers are {GRIEVANCE_OFFICERS}; how complaints are handled is on the{" "}
          <Link to={ROUTES.contact} className={linkClass}>
            Contact page
          </Link>
          .
        </p>
      </DocSection>
    </DocumentPage>
  );
}

import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { PLANS, SWAP_PACKS } from "@/config/plans";
import { CONTACT_EMAIL, LEGAL_UPDATED, OPERATOR } from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/** Cancellation, refunds and delivery, for what Campus Crush sells through Google Play. */
export default function Refunds() {
  const paid = PLANS.filter((plan) => plan.id !== "free");
  return (
    <DocumentPage
      title="Cancellation and refunds"
      intro={`How buying a plan or swaps on Campus Crush works. Last updated ${LEGAL_UPDATED}.`}
    >
      <DocSection title="What you're buying">
        <ul className="list-disc space-y-1.5 pl-5">
          {paid.map((plan) => (
            <li key={plan.id}>
              <span className="font-semibold text-foreground">{plan.name}</span>: {plan.price}, for{" "}
              {plan.period === "week" ? "7" : "30"} days from the moment the purchase is confirmed.
            </li>
          ))}
          <li>
            <span className="font-semibold text-foreground">Extra swaps</span>:{" "}
            {SWAP_PACKS.map((pack) => `${pack.swaps} for ${pack.price}`).join(", ")}. They never
            expire.
          </li>
        </ul>
        <p>
          You buy them in the Campus Crush Android app, through Google Play. Google Play takes the
          payment, and the price it shows before you pay is what you pay. {OPERATOR} never sees
          your card, UPI or bank details. A plan can't be bought while another is still running.
        </p>
      </DocSection>

      <DocSection title="Delivery">
        <p>
          Everything is digital. Nothing is shipped: a plan or swaps start in the app as soon as
          Google Play confirms the purchase, usually within seconds, and Google Play emails you a
          receipt.
        </p>
      </DocSection>

      <DocSection title="Cancellation">
        <p>
          Nothing renews by itself, so there's no subscription to cancel: a plan simply ends after
          its 7 or 30 days, and you're back on Free. A plan that has started can't be cancelled
          for a refund.
        </p>
      </DocSection>

      <DocSection title="Refunds">
        <p>
          <span className="font-semibold text-foreground">In the first 48 hours</span>, you can
          ask Google Play for a refund yourself, from your Google Play order history. Google
          decides those requests under its own refund policy. If it refunds a purchase, what you
          bought is taken back from your account.
        </p>
        <p>
          After that, a purchase that's active is final. We don't refund unused days or swaps, or a
          plan on an account that's deleted, or suspended or banned for breaking the{" "}
          <Link to={ROUTES.guidelines} className={linkClass}>
            Community guidelines
          </Link>
          .
        </p>
        <p>When a purchase can't give you what you paid for, it's refunded in full:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <span className="font-semibold text-foreground">Charged, but nothing arrived.</span>{" "}
            If Campus Crush can't deliver what you bought, we don't confirm the purchase, and
            Google Play refunds it automatically within 3 days.
          </li>
          <li>
            <span className="font-semibold text-foreground">Charged twice.</span> A second
            payment for the same purchase is refunded through Google Play.
          </li>
        </ul>
        <p>
          For anything else, write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}?subject=Refund`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>{" "}
          within 7 days, from the email you use on Campus Crush, with the order number from your
          Google Play receipt. Refunds go back to the way you paid, through Google Play, in the
          time your bank or payment method usually takes.
        </p>
      </DocSection>

      <DocSection title="Questions">
        <p>
          Anything else about a purchase is on the{" "}
          <Link to={ROUTES.contact} className={linkClass}>
            Contact page
          </Link>
          , and the{" "}
          <Link to={ROUTES.terms} className={linkClass}>
            Terms of use
          </Link>{" "}
          cover plans in full.
        </p>
      </DocSection>
    </DocumentPage>
  );
}

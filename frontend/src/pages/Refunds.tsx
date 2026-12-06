import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { PLANS } from "@/config/plans";
import { CONTACT_EMAIL, LEGAL_UPDATED, OPERATOR } from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/** Cancellation, refunds and delivery, for the plans Campus Crush sells. */
export default function Refunds() {
  const paid = PLANS.filter((plan) => plan.id !== "free");
  return (
    <DocumentPage
      title="Cancellation and refunds"
      intro={`How payments for Campus Crush plans work. Last updated ${LEGAL_UPDATED}.`}
    >
      <DocSection title="What you're buying">
        <ul className="list-disc space-y-1.5 pl-5">
          {paid.map((plan) => (
            <li key={plan.id}>
              <span className="font-semibold text-foreground">{plan.name}</span>: {plan.price}, for{" "}
              {plan.period === "week" ? "7" : "30"} days from the moment the payment is confirmed.
            </li>
          ))}
        </ul>
        <p>
          Every plan is a single payment, processed securely by Razorpay. {OPERATOR} never sees or
          keeps your card, UPI or bank details.
        </p>
        <p>
          You pay on our own payment page, pay.campuscrush.cc, which the app opens in your phone's
          browser; Razorpay takes the payment there. The app shows the result as soon as Razorpay
          confirms it. The page's link works for 30 minutes and only for what you chose.
        </p>
      </DocSection>

      <DocSection title="Delivery">
        <p>
          Plans are digital. Nothing is shipped: a plan starts in the app as soon as Razorpay
          confirms the payment, usually within seconds, and we email you a confirmation.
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
          Once a plan is active, its payment is final. We don't refund unused days or swaps, a
          plan replaced by a new purchase, or a plan on an account that's deleted, or suspended or
          banned for breaking the{" "}
          <Link to={ROUTES.guidelines} className={linkClass}>
            Community guidelines
          </Link>
          .
        </p>
        <p>When a payment can't give you what you paid for, it's refunded automatically:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <span className="font-semibold text-foreground">Charged twice.</span> A second payment
            for the same purchase is refunded in full.
          </li>
          <li>
            <span className="font-semibold text-foreground">Two plans at once.</span> A plan paid
            for while another is already running is refunded in full, so no paid days are lost.
          </li>
          <li>
            <span className="font-semibold text-foreground">Charged, but nothing arrived.</span>{" "}
            We check every unconfirmed payment with Razorpay within about 20 minutes and deliver
            it, or refund it in full if we can't.
          </li>
        </ul>
        <p>
          For anything else, use Report a problem in Settings → Payments, or write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>{" "}
          within 7 days with the email you use on Campus Crush and the Payment ID (it's in Settings
          → Payments and in your confirmation email). Refunds go back to the way you paid, through
          Razorpay; banks usually show them within 5 to 7 working days. Settings → Payments shows
          where a refund has got to.
        </p>
      </DocSection>

      <DocSection title="Questions">
        <p>
          Anything else about a payment is on the{" "}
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

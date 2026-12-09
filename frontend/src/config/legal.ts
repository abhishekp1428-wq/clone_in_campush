// The facts the legal pages state about who runs Campus Crush, in one place, so
// updating them when the team confirms the rest is a change here and nowhere else.

/** Who makes and runs Campus Crush. */
export const OPERATOR = "SixSevnSocials";
export const OPERATOR_SITE = "https://sixsevnsocials.com";
/**
 * What the operator is, said plainly: there is no company registration yet, so
 * the pages never imply one. Matches what sixsevnsocials.com says of itself.
 */
export const OPERATOR_STATUS = "an early-stage startup, not yet a registered company";
/** The people behind it, as sixsevnsocials.com names them. */
export const FOUNDERS: readonly { name: string; role: string }[] = [
  { name: "Abhishek Patel", role: "Founder & CEO" },
  { name: "Gourav Singh Chauhan", role: "Founder" },
  { name: "Abhay Singh", role: "CTO" },
];
/**
 * Where students write to us themselves: support, complaints to the Grievance
 * Officers, child safety reports, refunds and deleting an account. SixSevnSocials
 * keeps its mail in two inboxes on purpose, and this is the support one, as on
 * sixsevnsocials.com. Not an address on campuscrush.cc: that domain sends
 * (Amazon SES signs for it) but has no mailbox, so anything written to it would bounce.
 */
export const CONTACT_EMAIL = "officialsixsevnsocials@gmail.com";
/** SixSevnSocials' business inbox, for partnerships. Never for support. */
export const PARTNERSHIPS_EMAIL = "contact@sixsevnsocials.com";
/** India's IT Rules, 2021 ask for the Grievance Officer to be named. */
export const GRIEVANCE_OFFICERS = "Abhishek Patel (Founder & CEO) and Gourav Singh Chauhan (Founder)";
/**
 * The person Google Play (and anyone else) can reach about child safety, as its
 * Child Safety Standards policy requires of social and dating apps.
 */
export const CHILD_SAFETY_CONTACT = "Abhishek Patel (Founder & CEO)";
/** The courts named in the Terms, as on sixsevnsocials.com. */
export const COURTS = "Bhopal, Madhya Pradesh";
/** Shown on every legal page. */
export const LEGAL_UPDATED = "9 December 2026";

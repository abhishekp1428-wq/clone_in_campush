// The campus this build targets. Swapping these values re-targets the whole app
// (sign-up email check, onboarding copy, profiles and Discover) to another college.

export const COLLEGE_NAME = "MITS Gwalior";

/** The city the campus is in; "Where are you based?" starts from it. */
export const CAMPUS_CITY = "Gwalior";

/** Quick picks under the city field: the campus city and the towns students commute from. */
export const NEARBY_CITIES: readonly string[] = [CAMPUS_CITY, "Morena", "Datia", "Bhind", "Shivpuri"];

/**
 * Campuses offered when someone confirms where they study. The verified one
 * (`COLLEGE_NAME`, proven by their college email) comes first; the rest are
 * there for students whose campus isn't the one their address implies, and
 * anyone can type their own.
 */
export const COLLEGES: readonly string[] = [
  COLLEGE_NAME,
  "IIITM Gwalior",
  "Jiwaji University",
  "Amity University Gwalior",
  "ITM University Gwalior",
  "Prestige Institute Gwalior",
];

/** Only emails on this domain can join. */
export const COLLEGE_EMAIL_DOMAIN = "mitsgwl.ac.in";

/** Shown in the Welcome pill ("Built for your campus"). */
export const CAMPUS_LABEL = "your campus";

/** Discover's subtitle, after the college name. */
export const DISCOVER_TAGLINE = "People worth knowing";

// The launch campus, for copy and defaults (landing page, help text, the city
// "Where are you based?" starts from). Who can join and which college a
// student belongs to are the server's decisions (Phase 5).

export const COLLEGE_NAME = "MITS Gwalior";

/** The city the campus is in; "Where are you based?" starts from it. */
export const CAMPUS_CITY = "Gwalior";

/** Quick picks under the city field: the campus city and the towns students commute from. */
export const NEARBY_CITIES: readonly string[] = [CAMPUS_CITY, "Morena", "Datia", "Bhind", "Shivpuri"];

/** The launch campus's email domain, for help copy (the server decides who can join). */
export const COLLEGE_EMAIL_DOMAIN = "mitsgwl.ac.in";

/** Shown in the Welcome pill ("Built for your campus"). */
export const CAMPUS_LABEL = "your campus";

/** Discover's subtitle, after the college name. */
export const DISCOVER_TAGLINE = "People worth knowing";

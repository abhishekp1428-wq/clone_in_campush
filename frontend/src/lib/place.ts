import { CAMPUS_CITY } from "@/config/campus";

/**
 * Where someone is, as one short line: "MITS Gwalior · Hostel". The city only
 * appears when it isn't the campus's own ("MITS Gwalior · Day scholar · Morena"),
 * since everyone at a campus is, by default, in its city.
 */
export function placeLine(college: string, city: string, campusLocation: string): string {
  const elsewhere = city.trim() !== "" && city.trim().toLowerCase() !== CAMPUS_CITY.toLowerCase();
  return [college, campusLocation, elsewhere ? city.trim() : ""].filter(Boolean).join(" · ");
}

export interface GoogleDemoAccount {
  name: string;
  email: string;
}

/** Fictional accounts listed by the simulated Google account chooser. */
export const GOOGLE_DEMO_ACCOUNTS: readonly GoogleDemoAccount[] = [
  { name: "Abhay Singh", email: "25mc1ab2@mitsgwl.ac.in" },
  { name: "Demo Student", email: "25CS104@mitsgwl.ac.in" },
  { name: "Personal Account", email: "abhay@example.com" },
];

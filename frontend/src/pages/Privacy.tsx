import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";

const linkClass = "font-semibold text-primary-ink underline underline-offset-2";

/**
 * What the prototype does with a student's information, stated exactly. When a
 * real backend arrives (see ARCHITECTURE.md, "Plugging in a real backend"),
 * this page has to change with it.
 */
export default function Privacy() {
  return (
    <DocumentPage
      title="Privacy"
      intro="Campus Crush is a prototype. This page says plainly what it does with your information today — no more, no less."
    >
      <DocSection title="Where your information lives">
        <p>
          Everything you add — your profile and photos, your likes and passes, your matches and
          Duos, your confessions — is saved in this browser, on this device. None of it is sent to
          a Campus Crush server; there isn't one yet.
        </p>
        <p>
          That also means logging in on another phone starts fresh, and clearing this browser's
          site data erases it.
        </p>
      </DocSection>

      <DocSection title="Verification">
        <p>
          Your college email is how Campus Crush knows you're a student. In this prototype no email
          is sent: the one-time code is shown on screen instead.
        </p>
        <p>
          The live check uses your camera only while it's on screen. It doesn't take pictures,
          record, save or upload anything, and the camera turns off as soon as the check ends.
        </p>
      </DocSection>

      <DocSection title="What other students see">
        <p>
          Your profile shows what you choose to put on it: your name and @username, photos,
          program and year, where you're based, your interests and answers, and what you're here
          for. Your birthday only ever shows as your age.
        </p>
        <p>
          On Confessions, only your @username appears, and it doesn't open your profile. Inside a
          Duo, everything stays between the two of you.
        </p>
      </DocSection>

      <DocSection title="What other students never see">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your red flags. They're private preferences.</li>
          <li>Your birthday (only your age).</li>
          <li>Your email address.</li>
          <li>Who you passed on, and who you've blocked.</li>
        </ul>
      </DocSection>

      <DocSection title="Photos">
        <p>
          Photos you upload stay in this browser. The demo photos on bundled profiles load from
          public photo services (pravatar.cc and picsum.photos), which see an ordinary request
          from your browser, like any website would.
        </p>
      </DocSection>

      <DocSection title="Your controls">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Change anything on your profile in Profile → Edit profile.</li>
          <li>Report or block anyone from their profile; unblock in Settings → Blocked profiles.</li>
          <li>End a Duo with Unmatch in its settings.</li>
          <li>
            Log out in Settings: your account keeps everything, and your college email brings it
            back.
          </li>
          <li>
            Erase everything on this device, accounts included, with Settings → Developer → Erase
            all demo data.
          </li>
        </ul>
        <p>
          How everyone is expected to behave is in the{" "}
          <Link to={ROUTES.guidelines} className={linkClass}>
            Community guidelines
          </Link>
          .
        </p>
      </DocSection>
    </DocumentPage>
  );
}

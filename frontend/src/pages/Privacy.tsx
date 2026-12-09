import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage } from "@/components/layout/DocumentPage";
import { CONTACT_EMAIL, GRIEVANCE_OFFICERS, LEGAL_UPDATED, OPERATOR } from "@/config/legal";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

/**
 * What Campus Crush does with a student's information, stated exactly. When
 * what the server keeps (or the device saves) changes, this page changes with it.
 */
export default function Privacy() {
  return (
    <DocumentPage
      title="Privacy"
      intro={`This page says plainly what Campus Crush does with your information today — no more, no less. ${OPERATOR} runs Campus Crush. Last updated ${LEGAL_UPDATED}.`}
    >
      <DocSection title="Where your information lives">
        <p>
          Your account and profile are kept on the Campus Crush server: your email address, which
          campus it proved, whether you passed the live check and the card check, your profile
          answers and photos, and the sign-in sessions of your devices. Your red flags are stored
          encrypted and only ever shown to you.
        </p>
        <p>
          Your likes, passes, blocks and reports, your Discover preferences, your plan and your
          matches are kept on the server too, with, for each Duo, when you last opened it and
          whether you muted it. Reports are kept for Campus Crush to review; the person you report
          isn't told. When a moderator decides on a report, that decision and its reason are kept.
        </p>
        <p>
          Your Duo conversations are kept on the server too, stored encrypted, and in the app only
          you and the other person can read them. To be straight with you, that is not end-to-end
          encryption: Campus Crush holds the keys. In practice that means a moderator can open a
          message, and only when one of you reports it. Every time one does, it is recorded against
          their name in a log we keep. Once a Duo ends, neither of you can open it again.
        </p>
        <p>
          Your activity answers are kept on the server, encrypted. The other person sees an answer
          of yours only once the activity reveals it (for most, once you've both answered), and
          never before.
        </p>
        <p>
          What you share in a Duo's rooms is kept on the server too, for the two of you: your
          invitations, the music queue and your reactions to songs, the film you chose and where
          you are in it, and "That scene…".
        </p>
        <p>
          Your shared moments are kept on the server as well, for the two of you, so opening a Duo
          on another phone shows the same history.
        </p>
        <p>
          What stays only in this browser is small and about this device alone: your choice of
          theme, whether subtitles are on, which rooms you have opened, and which Campus stories
          you have watched. Clearing this
          browser's site data forgets those and nothing else.
        </p>
      </DocSection>

      <DocSection title="Verification">
        <p>
          Your email address is how Campus Crush knows you're a student: it has to be one your
          campus issues, and we email a one-time code to it each time you join or log in. Signing
          in with Google works only for accounts your campus manages.
        </p>
        <p>
          The live check uses your camera only while it's on screen. It asks you to make three quick
          moves (turn your head, blink, smile) and takes a photo at each one. The photos go to Campus
          Crush's own server, which checks that a real, live person made the moves, and are deleted
          as soon as they've been checked: they're never stored. We keep the result (passed or
          not), and, from the photo looking straight at the camera, a face reference: a set of
          numbers describing your face, stored encrypted, which can't be turned back into a
          picture. It's used for one thing: checking that your profile photos are of you, so
          nobody can make a profile from someone else's pictures. The camera turns off as soon as
          the check ends.
        </p>
        <p>
          Then you take a photo of your college ID or library card. Campus Crush's server sends it
          to Amazon Web Services, which reads the text on it, and checks that it's a card from your
          college, that its roll number is the one in your @mitsgwl.ac.in address, that it's still valid
          and that you're 18 or older (a library card doesn't show a date of birth, so you type
          yours). The answer comes back in seconds. The photo itself is never stored: it's read and
          dropped. One card can verify only one account.
        </p>
        <p>
          What the card says is kept, encrypted: your name, father's name, roll number, course,
          branch, date of birth, your and your father's mobile numbers, and the card's validity.
          None of it is shown in the app or to other students, and of the Campus Crush team only
          the owner can see it; every time they do is recorded. When the card's validity ends,
          you're asked for your current card.
        </p>
      </DocSection>

      <DocSection title="What other students see">
        <p>
          Your profile shows what you choose to put on it: your name and @username, photos,
          program and year, where you're based, your interests and answers, and what you're here
          for. Your birthday only ever shows as your age.
        </p>
        <p>
          Inside a Duo, everything stays between the two of you.
        </p>
      </DocSection>

      <DocSection title="What other students never see">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your red flags. They're private preferences.</li>
          <li>Your birthday (only your age).</li>
          <li>Your email address.</li>
          <li>Anything on your college ID or library card.</li>
          <li>Who you passed on, reported or blocked.</li>
        </ul>
      </DocSection>

      <DocSection title="Photos">
        <p>
          Photos you upload are stored privately with Amazon Web Services, not on a public page.
          Before a photo goes on your profile, Campus Crush makes a fresh copy of it without its
          hidden details (location, camera, date), and an automated check looks for content our
          guidelines don't allow. Only signed-in, verified students can see profile photos, through
          links that stop working after an hour.
        </p>
        <p>
          Your profile photos are also compared, on Campus Crush's own server, with the face from
          your live check. A photo with faces where none of them is you isn't accepted, and your
          first photo has to show you. Photos of places or things without anyone in them are fine
          after the first.
        </p>
        <p>
          Removing a photo deletes it. Photos you upload but never put on your profile are deleted
          after a day.
        </p>
      </DocSection>
      <DocSection title="Payments and email">
        <p>
          You buy plans and swaps in the Android app through Google Play, which takes the payment
          under Google's own privacy policy. We receive the purchase's order number, what you
          bought, the amount and its status, never your card, UPI or bank details. Payment records are kept for as long as Indian accounting
          and tax law requires (up to 8 years), and without your name once your account is deleted.
        </p>
        <p>
          We email you only your one-time sign-in codes and a confirmation when you buy a plan,
          from no-reply@campuscrush.cc through Amazon Web Services.
        </p>
      </DocSection>
      <DocSection title="Activity, invites and notifications">
        <p>
          When you open the app we note the time and keep count of the days in a row you've opened
          it. Discover uses when people last opened the app to show active students first; your
          streak is only ever shown to you.
        </p>
        <p>
          If you join with a friend's code, we keep who invited you so you both get your bonus
          swaps. Neither of you is shown to anyone else because of it.
        </p>
        <p>
          Notifications stay inside the app and never name who liked you or who joined. Turn each
          kind off in Settings → Notifications.
        </p>
      </DocSection>
      <DocSection title="Who else handles your information">
        <p>A few companies help run Campus Crush, each only for its part:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Amazon Web Services, in Mumbai: photos, photo checks, reading your card, and email.</li>
          <li>Oracle Cloud, in Mumbai: the server and its database.</li>
          <li>
            Google: Google Play delivers the Android app and takes payments; and signing in, only
            if you choose "Continue with Google".
          </li>
        </ul>
        <p>We don't sell your information, and we don't use it for advertising.</p>
      </DocSection>
      <DocSection title="How long we keep it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your account and everything in it: until you delete it, then 30 more days.</li>
          <li>A photo you upload but never use: one day.</li>
          <li>A photo of your card, and the live check's photos: never stored.</li>
          <li>
            What your card says, and your face reference: as long as your account (the card
            details until the card's validity ends).
          </li>
          <li>Payment records: up to 8 years, without your name once your account is deleted.</li>
          <li>Nightly backups of the database: 14 days, then they're deleted.</li>
          <li>
            After you delete your account: everything is kept, hidden from everyone, for 30 days,
            so logging in again brings it back. Then it's erased.
          </li>
          <li>
            After it's erased: a one-way scramble of your email, for 30 days. You can join again
            at any time; it only stops the same address claiming a friend's invite bonus twice. It
            can't be turned back into the address.
          </li>
        </ul>
      </DocSection>

      <DocSection title="Your controls">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Change anything on your profile in Profile → Edit profile.</li>
          <li>Report or block anyone from their profile; unblock in Settings → Blocked profiles.</li>
          <li>End a Duo with Unmatch in its settings.</li>
          <li>
            Log out in Settings: your account keeps everything, and the same email brings it
            back.
          </li>
          <li>
            Log out and erase what this device saved with Settings → This device → Log out and
            clear this device.
          </li>
          <li>
            Delete your account in Settings → Delete account, or by email if you don't have the
            app (see{" "}
            <Link to={ROUTES.deleteAccount} className={linkClass}>
              Delete your account
            </Link>
            ). It disappears at once, is kept for
            30 days in case you change your mind (log in to bring it back), and then everything on
            this page is erased, except the payment records the law makes us keep, without your
            name.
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
      <DocSection title="Your rights">
        <p>
          Under India's Digital Personal Data Protection Act you can see and correct your
          information (Profile → Edit profile, or ask us for a copy), have it erased by deleting
          your account, withdraw your consent the same way, name someone to act for you, and
          complain to our Grievance Officers, {GRIEVANCE_OFFICERS}, and then the Data Protection
          Board of India.
        </p>
      </DocSection>
      <DocSection title="Age">
        <p>
          Campus Crush is only for people 18 and older. If we learn that someone under 18 has
          joined, we delete their account. How we protect children is in our{" "}
          <Link to={ROUTES.childSafety} className={linkClass}>
            Child safety standards
          </Link>
          .
        </p>
      </DocSection>
      <DocSection title="Changes and contact">
        <p>
          If this policy changes in a way that matters, we'll say so in the app first. Last
          updated {LEGAL_UPDATED}. {OPERATOR} runs Campus Crush: write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
          , or see the{" "}
          <Link to={ROUTES.contact} className={linkClass}>
            Contact page
          </Link>{" "}
          for complaints.
        </p>
      </DocSection>
    </DocumentPage>
  );
}

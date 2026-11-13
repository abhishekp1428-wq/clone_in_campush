import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage, Faq } from "@/components/layout/DocumentPage";
import { APK_CERTIFICATE_SHA256 } from "@/config/app";
import { COLLEGE_EMAIL_DOMAIN, COLLEGE_NAME } from "@/config/campus";
import { PLANS } from "@/config/plans";

const linkClass = "font-semibold text-primary-ink underline underline-offset-2";

/** How Campus Crush works, in plain answers — each one describes what the app actually does. */
export default function Help() {
  return (
    <DocumentPage
      title="Help & FAQs"
      intro="Short answers about how Campus Crush works. If something here doesn't match what you see, the app is right and this page is out of date."
    >
      <DocSection title="Getting in">
        <Faq q="Who can join?">
          <p>
            Students of {COLLEGE_NAME} aged 18 and over, with a college email ending in @
            {COLLEGE_EMAIL_DOMAIN}. You confirm the email with a one-time code, then a quick live
            check shows you're a real person.
          </p>
        </Faq>
        <Faq q="Can I use Campus Crush in a browser?">
          <p>
            Not in a browser tab. Campus Crush runs as an app on your phone, and that's where you
            join and log in. On Android, download it, or add this site to your home screen and your
            phone installs it as an app. On iPhone, open the site in Safari and add it to your home
            screen the same way.
          </p>
        </Faq>
        <Faq q="Is the Android app safe to install?">
          <p>
            It isn't on the Play Store yet, so Android shows its usual warnings for apps from
            elsewhere. Download it only from this site, never from a file someone sends you: a copy
            from anywhere else could have been changed.
          </p>
          <p>
            The only permission it asks for is your camera, for the live check and your photos. It
            can't see your contacts, location, messages or files, and nothing about you is included in
            a phone backup.
          </p>
          <p>
            Every genuine Campus Crush app is signed with the same key, and Android checks that
            signature on every update: an app signed with any other key cannot install over it. Its
            fingerprint, if you ever want to check a file yourself, is{" "}
            <code className="break-all text-[0.95em] font-semibold">{APK_CERTIFICATE_SHA256}</code>.
          </p>
        </Faq>
        <Faq q="Why is there no password?">
          <p>
            Your college email is your key. Every time you log in, a fresh code goes to it, so
            there's nothing to remember and nothing to leak.
          </p>
        </Faq>
        <Faq q="I logged out. How do I get back in?">
          <p>
            Tap Log in and enter your college email. After the code, everything comes back on any
            device: your profile, likes, plan, matches, and what happened inside each Duo —
            its conversation, the activities you finished and your shared moments.
          </p>
        </Faq>
      </DocSection>

      <DocSection title="Discover and likes">
        <Faq q="How does Discover choose who I see?">
          <p>
            It shows people from your campus one at a time, starting with those you share the most
            with. Your branch and year help with the order but are never shown to anyone. There's no
            score. Tap "Why you're seeing them" on any card to read the reasons.
          </p>
        </Faq>
        <Faq q="What happens when I like someone?">
          <p>
            They'll find you at the top of their Matches, among the people who like them. If they
            like you back, it's a match, and the two of you get a Duo. In the same way, people who
            have already liked you wait at the top of your Matches.
          </p>
        </Faq>
        <Faq q="Can I get more swaps without paying?">
          <ul className="list-disc space-y-1 pl-5">
            <li>Liking back someone who already likes you never costs a swap.</li>
            <li>Get your college ID approved: 2 bonus swaps.</li>
            <li>Open the app 3 days in a row: 1 bonus swap, up to 4 a month.</li>
            <li>
              Invite friends (Profile → Invite friends): when one joins with your code, you both
              get 3. If they then buy Crush you get 5 more, or 10 for Crush+.
            </li>
          </ul>
          <p>Bonus swaps never expire, and they're used after your plan's own.</p>
        </Faq>
        <Faq q="Who can see who likes me?">
          <p>
            On Free you see the person who liked you most recently, and how many others there are.
            Crush and Crush+ show everyone. Either way, liking someone back is free.
          </p>
        </Faq>
        <Faq q="How many likes do I get?">
          <ul className="list-disc space-y-1 pl-5">
            {PLANS.map((plan) => (
              <li key={plan.id}>
                <span className="font-semibold text-foreground">{plan.name}</span> ({plan.price}):{" "}
                {plan.quota}
              </li>
            ))}
          </ul>
          <p>
            Free's 5 swaps are once per person: they don't refill. A paid plan's swaps last for
            the week (or 30 days) you bought, and then you're back on Free. Liking back someone who
            already likes you never costs a swap, and bonus swaps (2 for getting your college ID
            approved) never expire. Browsing, passing and viewing profiles are always free, and so
            are Campus and Confessions. Your plan also sets how many messages you can send and how
            many goes you get at the rooms and games: those refill every week on Free and Crush,
            and have no limit on Crush+.
            Profile → Likes &amp; plan shows what you have left and is where you buy a plan.
            Payment goes through Razorpay, nothing renews by itself, and your new swaps appear
            once the payment is confirmed.
          </p>
        </Faq>
        <Faq q="I passed on someone by mistake.">
          <p>Tap the undo button on Discover to bring back the last person you passed.</p>
        </Faq>
      </DocSection>

      <DocSection title="Duos">
        <Faq q="What's a Duo?">
          <p>
            The private space you share with a match: rooms for music, films, games, questions,
            planning a first hangout and campus things, a conversation, and the moments you collect
            along the way.
          </p>
        </Faq>
        <Faq q="Who can see our Duo?">
          <p>Only the two of you. Nothing in a Duo is shown anywhere else on Campus Crush.</p>
        </Faq>
        <Faq q="How do I end a Duo?">
          <p>
            Open the Duo, tap ••• for Duo settings, then Unmatch. The conversation, rooms and
            moments are gone for both of you. You can also mute a Duo there instead.
          </p>
        </Faq>
      </DocSection>

      <DocSection title="Confessions">
        <Faq q="Are confessions anonymous?">
          <p>
            Yes, to everyone on campus: a confession shows no name and no username, and nothing
            links it to your profile. The server keeps who wrote it, so you can delete your own and
            moderators can act on a report. Posts that tag an @handle or include an email address or
            phone number are held back.
            See the{" "}
            <Link to={ROUTES.guidelines} className={linkClass}>
              Community guidelines
            </Link>{" "}
            for what belongs on the wall.
          </p>
        </Faq>
      </DocSection>

      <DocSection title="Safety and privacy">
        <Faq q="How do I report or block someone?">
          <p>
            Open their profile and tap ••• → Report or block. Blocking removes them from Discover
            and ends any Duo you had.
          </p>
        </Faq>
        <Faq q="Can I unblock someone?">
          <p>Yes: Settings → Blocked profiles. They can show up in Discover again, as someone new.</p>
        </Faq>
        <Faq q="Who can see my red flags and birthday?">
          <p>
            Nobody. Your red flags are private, and your birthday only ever shows as your age. More
            in{" "}
            <Link to={ROUTES.privacy} className={linkClass}>
              Privacy
            </Link>
            .
          </p>
        </Faq>
        <Faq q="How do I delete my account?">
          <p>
            Settings → Delete account, then type DELETE. Your profile, photos, likes, matches and
            messages go at once. A paid plan ends with it and isn't refunded, and you can join again
            with the same email after 30 days.
          </p>
        </Faq>
        <Faq q="How do I get in touch?">
          <p>
            Write to us from the{" "}
            <Link to={ROUTES.contact} className={linkClass}>
              Contact page
            </Link>
            . Payments are explained in{" "}
            <Link to={ROUTES.refunds} className={linkClass}>
              Cancellation and refunds
            </Link>
            , and the rules for everyone in the{" "}
            <Link to={ROUTES.terms} className={linkClass}>
              Terms of use
            </Link>
            .
          </p>
        </Faq>
      </DocSection>
    </DocumentPage>
  );
}

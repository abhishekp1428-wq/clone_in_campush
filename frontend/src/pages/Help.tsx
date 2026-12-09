import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage, Faq } from "@/components/layout/DocumentPage";
import { APK_CERTIFICATE_SHA256 } from "@/config/app";
import { COLLEGE_EMAIL_DOMAIN, COLLEGE_NAME } from "@/config/campus";
import { DUO_FAQ } from "@/config/duoFaq";
import { PLANS } from "@/config/plans";
import { canPurchaseHere } from "@/lib/platform";

// An email address is one long word: at large text it breaks rather than running off the screen.
const linkClass = "font-semibold text-primary-ink underline underline-offset-2 [overflow-wrap:anywhere]";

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
            Students of {COLLEGE_NAME} aged 18 and over. You join with the email address the
            campus gave you — the one ending in @{COLLEGE_EMAIL_DOMAIN} — and confirm it with a
            one-time code. A quick live check then shows you're a real person, and a photo of your
            college ID or library card shows you're you.
          </p>
        </Faq>
        <Faq q="My card wasn't accepted. What now?">
          <p>
            Cards are read automatically and the answer comes back in seconds, with what was
            wrong. Usually it's the photo: lay the card flat in good light, fill the frame, and
            keep glare off the text, then take it again. The roll number on the card has to be
            the one in your @{COLLEGE_EMAIL_DOMAIN} address, and the card has to be your own and
            still valid. If you're sure it's right and it still isn't accepted, write to us.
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
            Your email address is your key. Every time you log in, a fresh code goes to it, so
            there's nothing to remember and nothing to leak.
          </p>
        </Faq>
        <Faq q="I logged out. How do I get back in?">
          <p>
            Tap Log in and enter the address you joined with. After the code, everything comes back on any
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
            Free's 7 swaps are once per person: they don't refill. Crush gives you 15 for the week;
            Crush+ runs 30 days and refills 15 every week, 60 in all. When a plan ends you're back on Free. Liking back someone who
            already likes you never costs a swap, and bonus swaps (2 for getting your college ID
            approved) never expire. Browsing, passing and viewing profiles are always free, and so
            is Campus. Messages are unlimited on both paid plans; Free gets one a week. How
            many goes you get at the rooms and games refills every week on Free and Crush,
            and have no limit on Crush+.
            {/* The iOS app sells nothing and, by Apple's rules, doesn't say where else to pay. */}
            {canPurchaseHere() ? (
              <>
                Profile → Likes &amp; plan shows what you have left and is where you buy a plan.
                You pay through Google Play. Nothing renews by itself, and your new swaps appear
                once Google Play confirms the purchase.
              </>
            ) : (
              <>Profile → Likes &amp; plan shows what you have left.</>
            )}
          </p>
        </Faq>
        {/* Names where paying happens, so like the answer above it stays out of the iOS app. */}
        {canPurchaseHere() && (
          <Faq q="I paid but my plan didn't start">
            <p>
              It usually starts within seconds. If your bank was slow, it starts by itself once
              Google Play confirms the payment, so don't pay again. A purchase we can't deliver is
              never confirmed, and Google Play refunds it in full within 3 days. Still stuck?
              Settings → Payments → Report a problem.
            </p>
          </Faq>
        )}
        <Faq q="I passed on someone by mistake.">
          <p>Tap the undo button on Discover to bring back the last person you passed.</p>
        </Faq>
      </DocSection>

      <DocSection title="Duos">
        <Faq q="What's a Duo?">
          <p>
            The private space you share with a match: games to play together, live or one move at a
            time, rooms for music, films and planning a first hangout, your conversation, and the
            moments you keep along the way.
          </p>
        </Faq>
        {DUO_FAQ.map(({ q, a }) => (
          <Faq key={q} q={q}>
            <p>{a}</p>
          </Faq>
        ))}
        <Faq q="How do I end a Duo?">
          <p>
            Open the Duo, tap ••• for Duo settings, then Unmatch. The conversation, rooms and
            moments are gone for both of you. You can also mute a Duo there instead.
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
            Settings → Delete account, then type DELETE. Your account disappears at once and
            everything in it is kept for 30 days, in case you change your mind: log in again
            before then and it all comes back. After 30 days it's erased for good, and you can join
            again with the same email as a new account. A paid plan ends with it and isn't
            refunded.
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

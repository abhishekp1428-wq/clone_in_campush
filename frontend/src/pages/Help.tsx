import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DocSection, DocumentPage, Faq } from "@/components/layout/DocumentPage";
import { COLLEGE_EMAIL_DOMAIN, COLLEGE_NAME } from "@/config/campus";
import { PLANS } from "@/config/plans";
import { otpService } from "@/services";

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
        <Faq q="Why is there no password?">
          <p>
            Your college email is your key. Every time you log in, a fresh code goes to it, so
            there's nothing to remember and nothing to leak.
          </p>
          {otpService.demoCode && (
            <p>
              In this prototype no email is actually sent: the code is always{" "}
              <span className="font-semibold text-foreground">{otpService.demoCode}</span>.
            </p>
          )}
        </Faq>
        <Faq q="I logged out. How do I get back in?">
          <p>
            Tap Log in and enter your college email. After the code, everything comes back: your
            profile, your plan, your matches and your Duos.
          </p>
        </Faq>
      </DocSection>

      <DocSection title="Discover and likes">
        <Faq q="How does Discover choose who I see?">
          <p>
            It shows people from your campus one at a time, starting with those you share the most
            with: program, year, interests, campus rhythm and what you're both here for. There's no
            score. Tap "Why you're seeing them" on any card to read the reasons.
          </p>
        </Faq>
        <Faq q="What happens when I like someone?">
          <p>
            Nothing they can see, until they like you back. Then it's a match, and the two of you
            get a Duo. People who have already liked you wait at the top of Matches.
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
            Only likes count. Browsing, passing and viewing profiles are always free. Change plan
            in Profile → Likes &amp; plan (the prototype takes no payment).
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
            They show your @username, never your name, and a username doesn't open a profile.
            Posts that tag an @handle or include an email address or phone number are held back.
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
      </DocSection>
    </DocumentPage>
  );
}

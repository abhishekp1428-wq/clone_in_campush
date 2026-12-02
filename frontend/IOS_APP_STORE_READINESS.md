# iOS app setup and App Store preparation

## Build and run

The iOS target is a Capacitor shell around the existing production website. It
uses `com.campuscrush.app`, the existing API and database, and the website's
first-party HttpOnly session cookie. It needs an internet connection to load
the application.

From `frontend/`, prepare the native project for the production site:

```sh
CAP_SERVER_URL=https://campuscrush.cc npm run ios:sync
open ios/App/App.xcodeproj
```

In Xcode, choose the **App** scheme and an iPhone simulator, then press **Run**.
For a physical iPhone, connect and unlock it, select the device, choose your
Apple development team in **Signing & Capabilities**, and press **Run**. The
bundle identifier must be registered to that team. App Store distribution
requires an active Apple Developer Program membership and signing set up by the
account holder.

The current development environment only has Apple's Command Line Tools. It
does not have the full Xcode app or simulator runtime, so simulator and device
builds must be performed on a Mac with Xcode installed.

## Review checklist

- Check the current [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
  before submission. In particular, guideline 4.2 requires useful app-specific
  value beyond a repackaged website, and guideline 1.2 covers user-generated
  content safety.
- **Payment blocker:** the existing plan and add-on swap purchases use Razorpay
  to unlock digital features and credits. Guideline 3.1.1 generally requires
  In-App Purchase for digital functionality; the current iOS client still
  exposes the Razorpay flow. Before submission, add a StoreKit purchase path
  and server-side transaction verification using the existing account and
  entitlement records, or confirm an Apple-approved alternative for the
  intended storefronts. Do not expose Razorpay purchases in the iOS app without
  an applicable Apple entitlement. See Apple's [payment rules](https://developer.apple.com/app-store/review/guidelines/#payments).
- Confirm the public [Privacy page](https://campuscrush.cc/privacy), [Terms](https://campuscrush.cc/terms),
  [Community Guidelines](https://campuscrush.cc/guidelines), and support contact are current.
- The app requires users to be 18 or older. Keep that eligibility rule in the
  review notes and select a matching age rating in App Store Connect.
- Account deletion is available in **Settings → Delete account**. Test deletion
  against the production API before submission.
- Reporting and blocking are available from profiles; reports are sent to the
  existing moderation service, and profile photos pass the existing moderation
  pipeline. Confirm filtering coverage for all user-submitted content and that
  moderators can respond promptly to reports before submission. Apple requires
  filtering, reporting, blocking, and published contact information for UGC apps.
- Complete App Store privacy disclosures from the actual production data flows
  and SDKs, including email, profile and uploaded photos, user content,
  verification, purchases, analytics/diagnostics if any, and the AWS, Oracle,
  Razorpay, and Google services described by the Privacy page.
- Provide Apple Review with a working 18+ reviewer account, login steps, and
  campus setup needed to reach the app's real features. Apple requires a
  non-expiring demo account when account-based features need sign-in; see
  [review information requirements](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/).
  The repository's existing reviewer grants expire within 30 days, so they do
  not meet that requirement as written. Arrange credentials that stay valid
  throughout review before submission. Keep private credentials out of this
  repository and ensure the reviewer can reach representative real content
  without relying on fabricated student accounts.
- Prepare current iPhone screenshots for the required App Store Connect device
  sizes ([current screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)),
  a truthful description and keywords, support and privacy URLs, age
  rating answers, and the export-compliance answers for the shipped app.
  The target is iPhone-only; include an iPhone with Dynamic Island screenshot,
  and show the app in use rather than only its splash or sign-in screen.
- Complete the current App Store privacy questionnaire and upload a privacy
  policy URL; Apple's [privacy details guidance](https://developer.apple.com/app-store/app-privacy-details/)
  explains the disclosures shown to customers.
- Verify camera permission text, the live check, profile and feed uploads,
  keyboard behavior, safe areas, external payment redirects, reporting,
  blocking, account deletion, and network failure recovery on real iPhones.
- The native target uses the same website content as Android. Review the app in
  TestFlight and confirm it provides sufficient app-specific value for Apple's
  review; approval is not guaranteed.

The iPhone download panel keeps its native install button disabled and marked
**Coming Soon** until a verified App Store or TestFlight link is configured.
After the app has a real listing or TestFlight distribution, set
`VITE_IOS_DISTRIBUTION_URL` in the frontend build environment to its canonical
Apple URL, for example `https://apps.apple.com/us/app/name/id1234567890` or
`https://testflight.apple.com/join/AbCdEfGh`. The frontend only accepts HTTPS
URLs on Apple's `apps.apple.com` or `testflight.apple.com` hosts with the
expected link path; the person configuring it must still verify that the link
opens the Campus Crush distribution. Rebuild the frontend after setting it.
Leave it unset until the link is live and verified. The Android APK download
flow remains unchanged.

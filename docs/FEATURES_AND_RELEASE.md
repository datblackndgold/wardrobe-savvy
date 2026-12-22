# Wardrobe Savvy feature expansion

This release builds on the browsing, matching and try-on reliability changes in PR #4. It is a release candidate; it has not been published to app stores or deployed to Firebase.

## Features implemented

| Experience | What works | How to reach it |
| --- | --- | --- |
| Daily dashboard | Live ready-to-wear count, wardrobe rotation, wear days, laundry count, today's calendar entries and underused pieces | Home |
| Wear diary | Day and evening outfits, past dates, notes, editing and removal; an item counts once per local day across both outfits | Home → Log today's outfit; or an outfit suggestion → Wear diary |
| Clothing care | Clean/laundry/repair state; archive/donate/sold state; brand, size, material, fit/care notes and item favorites | Home → Clothing care |
| Capsules | Named collections with editable clothing selections; outfit generation restricted to the capsule | Home → Capsules |
| Travel packing | 1–60-day trips, destination, dates, manually selected climate, optional laundry, separates/one-piece preference, clothing suggestions, shortage hints, packing checkmarks and essentials quantities | Home → Travel packing |
| Thoughtful wishlist | Saved links and prices, planned cost per wear, exact category/color duplicate hints and bounded category-based combination previews | Home → Wishlist |
| Batch photo import | Up to 12 photos per batch, optional existing image-analysis labels, manual review, sequential saves, per-photo errors, stable IDs for retries and stop-after-current-photo control | Home → Import photos |
| Style briefs | User descriptions contribute to matching; recognized occasion/weather terms apply preferences; underused-piece preference; unavailable pieces stay out of new suggestions | Outfit suggestions |
| Offline browsing | Previously synced wardrobe and planning data are saved on device under an account-specific key; live data wins over an older cache | Available throughout the new screens |
| Portable data | CSV wardrobe export and JSON wardrobe/planning export, with sharing chosen by the user | Home → Your data |

Existing outfit calendars, favorites, saved outfits, budget tracking, gamification, profile preferences and manual virtual try-on remain available from the dashboard. Budget cost-per-wear values and insights now consume the shared wear history.

## Important boundaries

- Packing climate is a preference entered by the user, not a destination forecast. Clothing suggestions only choose existing available pieces. Essentials quantities are editable by choosing trip length and laundry availability.
- Wishlist combinations compare garment categories. They are not fit guarantees or verified styling judgments. Prices are entered by the user; the app does not scrape retailers or initiate purchases.
- New wishlist prices support USD, EUR, GBP and CAD with two decimal places. Spending is grouped by currency; the dashboard does not invent currency conversions.
- One clothing item per import photo. Background removal remains in the existing try-on pipeline; batch imports do not claim multi-garment photo segmentation or automatic cutouts.
- Offline support is browsing/export of previously saved data. Mutating actions require a connection. An offline write queue with conflict resolution is not implemented.
- Offline copies contain metadata and photo links. Image availability depends on the device's image cache; a managed offline image pack is not implemented.
- JSON export includes wardrobe items, usage logs, purchases, capsules/trips, wear diary, wishlist and outfit-calendar entries. It is not an account-wide backup of saved outfit boards, try-on images or authentication/profile data. CSV includes only wardrobe fields and calculated usage/cost-per-wear values.
- Daily usage counts apply to diary entries created by this flow. Older imported usage history remains readable. No scheduled outfit is marked worn automatically.
- The existing free/pro item checks are preserved in the importer. Commercial tier limits still need authoritative server-side enforcement; client-side checks alone are not an abuse-prevention mechanism.

## Data and correctness

The authenticated user's data lives under `users/{uid}`. New collections are `wearDiary`, `styleCollections` and `wishlist`; daily wear events use `usageLogs`. Wardrobe records gain optional clothing metadata and care/status fields.

Wear edits use a Firestore transaction. Both diary slots reference one item/day usage document. Adding the first reference increments wear count, removing the final reference decrements it, and repeated or concurrent saves do not double count. Changes to collection names/items preserve packing checks that remain relevant.

The data provider rejects cache entries for a different account, clears visible state on account changes, ignores late responses from the previous account and avoids replacing live snapshots with an older cache. Exported CSV values escape spreadsheet formulas.

Firestore rules retain owner isolation, reject invalid collection/wishlist states and protect server-owned XP/statistics. Optional wardrobe metadata uses bounded validation compatible with Firebase's rule-evaluation limits. Existing pending-image and try-on/calendar payloads have explicit owner-scoped rules.

## Validation

```sh
npm ci --legacy-peer-deps
npm test
npm run typecheck
npx --yes --package firebase-tools@14 firebase emulators:exec --only firestore,storage --project demo-wardrobe-savvy "npm run test:emulators"
npx expo export --platform android --output-dir dist/android
npx expo export --platform ios --output-dir dist/ios
```

The unit suite includes offline/provider races, date boundaries, usage calculations, packing, wishlists, CSV safety, import retry/recovery and existing matching/try-on regressions. Emulator tests exercise actual store transactions and ownership rules, including concurrent diary saves and fully populated wardrobe documents.

Before release, test on physical iOS and Android devices: photo permissions and limited-library access, large batches and retry/cancel, keyboard and large text, screen rotation, real outfit relevance, packing state across devices, CSV/JSON sharing, account switching and native try-on capture/gestures. Verify Pro access with store sandbox accounts. Deploy reviewed Firestore and Storage rules before distributing the feature build. Image analysis and subscriptions require the app's existing backend/RevenueCat configuration.

## Next capabilities that need a separate implementation and rollout

| Capability | Work still required |
| --- | --- |
| Secure conversational stylist | Authenticated server AI gateway, quotas, abuse controls, provider configuration, grounding/evaluation and streaming UI |
| Photorealistic try-on | Suitable licensed model/provider, explicit photo consent and retention policy, job queue, cost controls and device-quality evaluation; current try-on is a manual overlay editor |
| Email/receipt and retailer import | User-authorized connectors, parser accuracy, product-image rights, deduplication and revocation/deletion flows |
| Social styling/shared closets | Explicit sharing permissions, revocation, reporting, moderation, blocking and abuse handling |
| Offline editing | Durable per-account outbox, conflicts, retries and synchronization status |
| Full account/image backup and restore | Media archives, saved outfit/try-on inclusion, import validation and conflict handling |
| Accessibility, theme and performance polish | Physical-device audits, dark theme, screen-reader walkthroughs, startup/large-closet profiling and real-user quality measurements |

## Feature research

Product decisions were informed by the providers' published feature lists:

- [Stylebook features](https://www.stylebookapp.com/features.html): wear history, cost per wear, clothing status, packing and outfit organization.
- [Indyx](https://www.myindyx.com/): closet analytics, outfit planning, capsules, packing lists and wishlists.
- [Whering](https://whering.co.uk/): wardrobe cataloging, daily styling, packing and cost-per-wear tracking.
- [Acloset](https://www.acloset.app/): digital wardrobe and AI-assisted styling.

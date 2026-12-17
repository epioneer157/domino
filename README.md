# Domino Words
Bare React Native iOS app (no Expo), bundle ID `com.epioneer.dominowords`.

The approved offline web game is bundled into a React Native WebView to retain its precise CSS, responsive layout and gesture/animation behavior. Native Swift StoreKit 2 handles verified consumable hint purchases, transaction deduplication, and atomic saved game/hint balances. There is no level picker: progression is automatic every 10 boards, with a new randomized 100-board campaign after level 10. Board selection prioritizes a five-board word cooldown and discourages repeats within ten boards. Existing version 5 saves retain completed and current boards; only future layouts are reselected at the same difficulty. Original puzzle IDs are retained. The finite vocabulary can still require an occasional repeat.

## Build
Run `npm ci`, `npm run check`, `npm run bundle-game`, then `cd ios && bundle exec pod install`. Open the resulting workspace in Xcode. This project targets iOS; Android is not configured.

## TestFlight
The workflow runs on GitHub macOS, tests the campaign, builds a simulator app, archives iOS and uploads to App Store Connect, then checks that the processed build was assigned to the internal tester group. Set GitHub Actions secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY`, `APPLE_TEAM_ID`. Optional manual signing uses `IOS_DISTRIBUTION_P12_BASE64`, `IOS_DISTRIBUTION_P12_PASSWORD`, `DOMINOWORDS_APPSTORE_PROFILE_BASE64`. Never commit any of these. Configure the internal tester group named Domino Words Internal.

StoreKit products, consumable: `com.epioneer.dominowords.hints.5` ($0.99), `com.epioneer.dominowords.hints.15` ($1.99), `com.epioneer.dominowords.hints.40` ($3.99). The native app uses the localized App Store price and does not simulate crediting purchases. The standalone browser prototype still uses demo purchases.

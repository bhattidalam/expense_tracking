# Expense Tracking for iPhone

SwiftUI app for iOS 26 or later, built with Xcode. It signs in with the hosted Supabase project and reads data through the web app's API.

## Run it in the simulator

```sh
apps/ios/scripts/configure.sh   # points the app at the hosted sandbox
```

Then open `apps/ios/ExpenseTracking.xcodeproj` and run the `ExpenseTracking` scheme on an iPhone simulator. Sign in with a sandbox account. The sandbox holds made-up bank data.

To use a web app running on this Mac instead, run `apps/ios/scripts/configure.sh local`, then `npm run build && npm run start:live` and, for Sync now, `npm run worker:live`. That is real bank data, so do not disconnect a bank while testing.

To see the app with made-up data and no server, add `-demo` to the scheme's launch arguments.

## Design

The screens follow the web app's light design (`apps/web/app/app.css`). `ExpenseTracking/Theme.swift` holds the same colours and the Urbanist font.

## Not in the app yet

- Connecting and reconnecting banks inside the app (Plaid Link). The Accounts screen opens the web app's page for that. Banks that use OAuth need universal links, which need a paid Apple developer account.
- Running on a real iPhone. That needs an Apple developer team for signing.

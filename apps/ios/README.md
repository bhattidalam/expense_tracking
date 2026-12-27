# Expense Tracking for iPhone

SwiftUI app for iOS 26 or later, built with Xcode. It signs in with the hosted Supabase project and reads data through the web app's API.

## Run it in the simulator

```sh
apps/ios/scripts/configure.sh   # copies the Supabase URL and publishable key from .env.plaid-live
npm run build && npm run start:live
```

In another terminal, run `npm run worker:live`. Then open `apps/ios/ExpenseTracking.xcodeproj` and run the `ExpenseTracking` scheme on an iPhone simulator. Sign in with your app account.

This is real bank data. Do not disconnect a bank while testing.

To see the app with made-up data and no server, add `-demo` to the scheme's launch arguments.

## Not in the app yet

- Connecting and reconnecting banks (Plaid Link). Banks that use OAuth need a hosted HTTPS address first.
- Running on a real iPhone. That needs an Apple developer team for signing and a hosted API.
- A light appearance. The app is dark for now.

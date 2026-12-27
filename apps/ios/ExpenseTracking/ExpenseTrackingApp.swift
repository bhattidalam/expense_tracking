import SwiftUI

@main
struct ExpenseTrackingApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            Group {
                switch model.phase {
                case .starting:
                    ProgressView("Loading your workspace…")
                case .notConfigured:
                    ContentUnavailableView("Setup needed", systemImage: "gearshape",
                                           description: Text("Run apps/ios/scripts/configure.sh, then build again."))
                case .signedOut:
                    SignInView()
                case .signedIn:
                    RootView()
                }
            }
            .environment(model)
            .preferredColorScheme(.dark)
            .task { await model.start() }
        }
    }
}

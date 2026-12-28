import SwiftUI

@main
struct ExpenseTrackingApp: App {
    @State private var model = AppModel()

    init() { Urbanist.register() }

    var body: some Scene {
        WindowGroup {
            Group {
                switch model.phase {
                case .starting:
                    ZStack {
                        PageBackground()
                        ProgressView("Loading your workspace…")
                    }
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
            .font(.ui(15))
            .foregroundStyle(Palette.ink)
            .tint(Palette.ink)
            .preferredColorScheme(.light)
            .task { await model.start() }
        }
    }
}

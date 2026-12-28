import Auth
import Foundation
import Observation

@MainActor @Observable
final class AppModel {
    enum Phase { case starting, notConfigured, signedOut, signedIn }

    private(set) var phase = Phase.starting
    private(set) var overview: Overview?
    private(set) var service: ExpenseService?
    private(set) var isDemo = false
    private(set) var webURL: URL?
    var tab = AppTab.initial
    /// The Activity search, held here so other screens can open a category.
    var category: String?
    var query = ""
    var month: String?
    var account: String?
    var loadError: String?
    /// Bumped after a change so screens holding their own lists fetch again.
    private(set) var revision = 0

    private var auth: AuthClient?

    func start() async {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-demo") {
            isDemo = true
            service = DemoService()
            phase = .signedIn
            return await reload()
        }
        #endif
        guard let config = AppConfig.load() else { phase = .notConfigured; return }
        let auth = config.authClient()
        self.auth = auth
        webURL = config.apiURL
        service = RemoteService(baseURL: config.apiURL) { try await auth.session.accessToken }
        if (try? await auth.session) != nil {
            phase = .signedIn
            await reload()
        } else {
            phase = .signedOut
        }
    }

    func signIn(email: String, password: String) async throws {
        guard let auth else { return }
        _ = try await auth.signIn(email: email, password: password)
        phase = .signedIn
        await reload()
    }

    func signOut() async {
        try? await auth?.signOut(scope: .local)
        overview = nil
        month = nil
        account = nil
        category = nil
        query = ""
        tab = .overview
        loadError = nil
        phase = isDemo ? .signedIn : .signedOut
        if isDemo { await reload() }
    }

    func reload() async {
        guard let service else { return }
        let requested = (month, account)
        do {
            let result = try await service.overview(month: requested.0, account: requested.1)
            // A slower, older request must not replace what the person picked since.
            guard requested == (month, account) else { return }
            overview = result
            loadError = nil
        } catch is CancellationError {
        } catch {
            guard requested == (month, account) else { return }
            // The server no longer accepts the session, so only signing in again helps.
            if (error as? ServiceError)?.status == 401 { return await signOut() }
            loadError = error.localizedDescription
        }
    }

    func select(month: String?, account: String?) async {
        self.month = month
        self.account = account
        overview = nil
        loadError = nil
        await reload()
    }

    var accounts: [Account] { overview?.wallet.accounts ?? [] }
    var connections: [Connection] { overview?.wallet.connections ?? [] }
    var importing: Bool { connections.contains { $0.status == "syncing" } }

    func showActivity(category: String? = nil) {
        self.category = category
        query = ""
        tab = .activity
    }

    func changed() async {
        revision += 1
        await reload()
    }
}

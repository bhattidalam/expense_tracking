import Auth
import Foundation

/// Everything the screens need, so the demo data and the real server are interchangeable.
protocol ExpenseService {
    func overview(month: String?, account: String?) async throws -> Overview
    func transactions(month: String, account: String?, category: String?, query: String, cursor: String?) async throws -> EntryPage
    func add(_ purchase: NewPurchase) async throws
    func sync(connection: String) async throws
    func disconnect(connection: String) async throws
}

struct ServiceError: LocalizedError {
    let message: String
    var status = 0
    var errorDescription: String? { message }
}

struct AppConfig {
    let supabaseURL: URL
    let key: String
    let apiURL: URL

    static func load() -> AppConfig? {
        func value(_ name: String) -> String { Bundle.main.object(forInfoDictionaryKey: name) as? String ?? "" }
        let key = value("SupabasePublishableKey")
        guard !key.isEmpty,
              let supabase = URL(string: value("SupabaseURL")), supabase.host != nil,
              let api = URL(string: value("APIBaseURL")), api.host != nil else { return nil }
        return AppConfig(supabaseURL: supabase, key: key, apiURL: api)
    }

    /// The session is kept in the Keychain by the library.
    func authClient() -> AuthClient {
        AuthClient(
            url: supabaseURL.appendingPathComponent("auth/v1"),
            headers: ["apikey": key, "Authorization": "Bearer \(key)"],
            // Named for the project, so pointing the app elsewhere never reuses another project's session.
            storageKey: "session-\(supabaseURL.host ?? "")",
            localStorage: KeychainLocalStorage(),
            logger: nil
        )
    }
}

struct RemoteService: ExpenseService {
    let baseURL: URL
    let token: () async throws -> String

    func overview(month: String?, account: String?) async throws -> Overview {
        try await send("GET", "api/overview", query: ["month": month, "account": account, "trend": "1"])
    }

    func transactions(month: String, account: String?, category: String?, query: String, cursor: String?) async throws -> EntryPage {
        try await send("GET", "api/transactions", query: [
            "month": month, "account": account, "category": category,
            "query": query.isEmpty ? nil : query, "cursor": cursor,
        ])
    }

    func add(_ purchase: NewPurchase) async throws {
        let _: Ignored = try await send("POST", "api/transactions", body: JSONEncoder().encode(purchase))
    }

    func sync(connection: String) async throws {
        let _: Ignored = try await send("POST", "api/connections/\(connection)/sync")
    }

    func disconnect(connection: String) async throws {
        let _: Ignored = try await send("DELETE", "api/connections/\(connection)")
    }

    private struct Ignored: Decodable {}
    private struct Failure: Decodable { let error: String }

    private func send<T: Decodable>(_ method: String, _ path: String, query: [String: String?] = [:], body: Data? = nil) async throws -> T {
        var parts = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        let items = query.compactMap { name, value in value.map { URLQueryItem(name: name, value: $0) } }
        if !items.isEmpty { parts.queryItems = items }
        // URLComponents leaves "+" alone, and the server would read it as a space.
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")

        var request = URLRequest(url: parts.url!)
        request.httpMethod = method
        request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch let error as URLError where error.code != .cancelled {
            throw ServiceError(message: "Could not reach the server at \(baseURL.absoluteString). Check that it is running.")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode(Failure.self, from: data))?.error
            throw ServiceError(message: message ?? "The server returned an error (\(status)).", status: status)
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(T.self, from: data)
    }
}

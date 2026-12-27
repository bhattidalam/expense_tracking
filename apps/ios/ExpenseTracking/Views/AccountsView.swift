import SwiftUI

struct AccountsView: View {
    @Environment(AppModel.self) private var model
    @State private var selected: Account?
    @State private var disconnecting: Connection?
    @State private var message: String?
    @State private var busy: String?

    var body: some View {
        Screen(title: "Accounts", showsFilters: false, showsAdd: false) { data in
            if let message { Notice(title: "Accounts", text: message, color: .orange) }
            ForEach(data.wallet.accounts) { account in
                Button { selected = account } label: { AccountCard(account: account) }.buttonStyle(.plain)
            }
            ForEach(data.wallet.connections) { connectionCard($0) }
            Text("Connecting and reconnecting banks is not in the iPhone app yet. Use the web app for now.")
                .font(.footnote).foregroundStyle(.secondary)
            Button { Task { await model.signOut() } } label: {
                Text("Sign out").frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
            }
            .buttonStyle(.plain)
            .card()
        }
        .sheet(item: $selected) { AccountDetailView(account: $0) }
        .alert("Disconnect \(disconnecting?.institutionName ?? "bank")?",
               isPresented: Binding(get: { disconnecting != nil }, set: { if !$0 { disconnecting = nil } }),
               presenting: disconnecting) { connection in
            Button("Disconnect", role: .destructive) {
                run(connection) { try await $0.disconnect(connection: connection.id) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { _ in
            Text("This removes the connection, its accounts, and imported transactions. Manual purchases stay in your history.")
        }
    }

    private func connectionCard(_ connection: Connection) -> some View {
        let synced = Format.timestamp(connection.lastSuccessfulSyncAt).map { " · Last synced \($0)" } ?? ""
        let status: (String, Color) = switch connection.status {
        case "connected": ("Connected", .secondary)
        case "syncing": ("Syncing", .secondary)
        case "reauth_required": ("Reconnect required", .orange)
        case "disconnecting": ("Disconnecting", .secondary)
        default: ("Sync failed", .red)
        }
        return VStack(alignment: .leading, spacing: 10) {
            Text(connection.institutionName).font(.headline)
            Text(status.0 + synced).font(.footnote).foregroundStyle(status.1)
            HStack(spacing: 8) {
                if ["connected", "error"].contains(connection.status) {
                    Button(busy == connection.id ? "Working…" : "Sync now") {
                        run(connection) { try await $0.sync(connection: connection.id) }
                    }
                }
                Button("Disconnect", role: .destructive) { disconnecting = connection }
            }
            .buttonStyle(.bordered).buttonBorderShape(.capsule)
            .disabled(busy != nil)
        }
        .card()
    }

    private func run(_ connection: Connection, _ action: @escaping (ExpenseService) async throws -> Void) {
        guard let service = model.service else { return }
        busy = connection.id
        message = nil
        Task {
            do { try await action(service) } catch { message = error.localizedDescription }
            await model.changed()
            busy = nil
        }
    }
}

struct AccountDetailView: View {
    @Environment(AppModel.self) private var model
    let account: Account

    var body: some View {
        let connection = model.overview?.wallet.connections.first { $0.id == account.connectionId }
        SheetScaffold(title: account.name) {
            AccountCard(account: account)
            DetailRows(rows: [
                ("Institution", connection?.institutionName ?? "—"),
                ("Type", account.kindName),
                ("Account ending", account.maskedName.isEmpty ? "—" : account.maskedName),
                ("Available balance", Format.money(account.availableBalanceMinor, currency: account.currency)),
                ("Current balance", Format.money(account.currentBalanceMinor, currency: account.currency)),
                ("Status", connection?.status == "connected" ? "Connected" : "Needs attention"),
                ("Balance as of", Format.timestamp(account.balanceAt) ?? "—"),
            ])
        }
    }
}

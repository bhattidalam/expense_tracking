import SafariServices
import SwiftUI

struct AccountsView: View {
    @Environment(AppModel.self) private var model
    @State private var selected: Account?
    @State private var disconnecting: Connection?
    @State private var message: String?
    @State private var busy: String?
    @State private var inWeb = false

    var body: some View {
        Screen(title: "Accounts", showsFilters: false, showsAdd: false) { data in
            if let message { Banner(title: "That did not work", text: message, color: Palette.red) }
            ForEach(data.wallet.connections.filter { $0.status == "reauth_required" }) { connection in
                Banner(title: "\(connection.institutionName) needs you to sign in again",
                       text: "Its balances stop updating until you do.", color: Palette.amber)
            }
            if data.wallet.accounts.isEmpty, data.recent.isEmpty {
                EmptyPanel(title: "No accounts yet", text: "Connect a bank to see your balances and spending here.") {
                    Button("Connect account", action: openWeb).buttonStyle(.solidPill)
                }
            } else {
                if !data.wallet.accounts.isEmpty { accounts(data.wallet.accounts.sorted) }
                Button("+ Connect account", action: openWeb).buttonStyle(.solidBlock)
            }
            if !data.wallet.connections.isEmpty { connections(data.wallet.connections) }
            Text("Banks are connected and reconnected on the web page, which opens here. You may need to sign in to it once.")
                .font(.ui(12)).foregroundStyle(Palette.muted)
            Button("Sign out") { Task { await model.signOut() } }.buttonStyle(.pill)
        }
        .sheet(item: $selected) { AccountDetailView(account: $0) }
        .fullScreenCover(isPresented: $inWeb, onDismiss: { Task { await model.changed() } }) {
            if let url = model.webURL { WebPage(url: url.appendingPathComponent("accounts")).ignoresSafeArea() }
        }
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

    private func openWeb() {
        if model.webURL == nil {
            message = "Demo data has no web page to connect a bank on."
        } else {
            inWeb = true
        }
    }

    private func accounts(_ list: [Account]) -> some View {
        VStack(spacing: 0) {
            ForEach(list) { account in
                if account.id != list.first?.id { Rule() }
                Button { selected = account } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(account.name).font(.ui(15, 600)).lineLimit(1)
                            Text("\(account.ending) · \(account.balanceKind)").font(.ui(12)).foregroundStyle(Palette.muted)
                        }
                        Spacer(minLength: 8)
                        Text(Format.money(account.shownBalance, currency: account.currency)).font(.ui(15, 700))
                    }
                    .frame(minHeight: 58)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        .panel(vertical: 6)
    }

    private func connections(_ list: [Connection]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            PanelHead(title: "Bank connections")
            ForEach(list) { connection in
                Rule()
                VStack(alignment: .leading, spacing: 4) {
                    Text(connection.institutionName).font(.ui(15, 700))
                    Text(status(connection)).font(.ui(12))
                        .foregroundStyle(connection.status == "error" ? Palette.red
                                         : connection.status == "reauth_required" ? Palette.amber : Palette.muted)
                    HStack(spacing: 8) {
                        if connection.status == "reauth_required" {
                            Button("Reconnect", action: openWeb).buttonStyle(.solidPill)
                        }
                        if ["connected", "error"].contains(connection.status) {
                            Button(busy == connection.id ? "Sync requested" : "Sync now") {
                                run(connection) { try await $0.sync(connection: connection.id) }
                            }
                            .buttonStyle(.pill)
                        }
                        Button("Disconnect") { disconnecting = connection }.buttonStyle(.dangerPill)
                    }
                    .padding(.top, 4)
                    .disabled(busy != nil)
                }
                .padding(.vertical, 4)
            }
        }
        .panel()
    }

    private func status(_ connection: Connection) -> String {
        let names = ["syncing": "Importing transactions", "connected": "Connected", "error": "Sync failed",
                     "reauth_required": "Reconnect required", "disconnecting": "Disconnect in progress"]
        let synced = Format.timestamp(connection.lastSuccessfulSyncAt).map { " · Last synced \($0)" } ?? ""
        return (names[connection.status] ?? connection.status) + synced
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

/// The web app inside the app, for the steps that still happen there.
private struct WebPage: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController { SFSafariViewController(url: url) }
    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}

struct AccountDetailView: View {
    @Environment(AppModel.self) private var model
    let account: Account

    var body: some View {
        let connection = model.connections.first { $0.id == account.connectionId }
        SheetScaffold(title: account.name) {
            DetailRows(rows: [
                ("Institution", connection?.institutionName ?? "Local fixture"),
                ("Type", account.kindName),
                ("Account ending", account.ending),
                ("Available balance", Format.money(account.availableBalanceMinor, currency: account.currency)),
                ("Current balance", Format.money(account.currentBalanceMinor, currency: account.currency)),
                ("Status", connection.map { $0.status == "connected" ? "Connected" : "Needs attention" } ?? "Available"),
                ("Balance as of", Format.timestamp(account.balanceAt) ?? "Unavailable"),
            ])
        }
    }
}

import SwiftUI

extension View {
    func card(_ padding: CGFloat = 16) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 26))
    }
}

/// Title row, month and account filters, and the scrolling body shared by the four tabs.
struct Screen<Content: View>: View {
    @Environment(AppModel.self) private var model
    let title: String
    var showsFilters = true
    var showsAdd = true
    @ViewBuilder let content: (Overview) -> Content

    @State private var picking = false
    @State private var adding = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(title).font(.largeTitle.bold())
                    Spacer()
                    if showsAdd, model.overview?.wallet.accounts.isEmpty == false {
                        Button { adding = true } label: {
                            Image(systemName: "plus").font(.title3.weight(.semibold)).frame(width: 30, height: 36)
                        }
                        .buttonStyle(.glassProminent)
                        .buttonBorderShape(.circle)
                        .accessibilityLabel("Add transaction")
                    }
                }
                .frame(minHeight: 50)

                if let overview = model.overview {
                    if showsFilters, !overview.wallet.accounts.isEmpty {
                        HStack(spacing: 8) {
                            chip(Format.month(overview.month))
                            chip(overview.wallet.accounts.first { $0.id == model.account }?.name ?? "All accounts")
                        }
                    }
                    if let error = model.loadError { Notice(title: "Could not refresh", text: error, color: .orange) }
                    content(overview)
                } else if let error = model.loadError {
                    VStack(alignment: .leading, spacing: 12) {
                        Notice(title: "Could not load your workspace", text: error, color: .red)
                        Button("Try again") { Task { await model.reload() } }.buttonStyle(.borderedProminent)
                        Button("Sign out", role: .destructive) { Task { await model.signOut() } }
                    }
                } else {
                    LoadingCards()
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 16)
        }
        .background(Color(.systemGroupedBackground))
        .refreshable { await model.changed() }
        .sheet(isPresented: $picking) { FilterSheet() }
        .sheet(isPresented: $adding) { AddTransactionView() }
    }

    private func chip(_ label: String) -> some View {
        Button("\(label) ▾") { picking = true }
            .buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
            .lineLimit(1)
    }
}

struct Notice: View {
    let title: String
    let text: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(color)
            Text(text).font(.footnote).foregroundStyle(.secondary)
        }
        .card()
        .overlay(RoundedRectangle(cornerRadius: 26).stroke(color.opacity(0.7)))
    }
}

struct LoadingCards: View {
    var body: some View {
        VStack(spacing: 12) {
            ForEach(0..<3, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 8) {
                    Capsule().frame(width: 80, height: 10)
                    RoundedRectangle(cornerRadius: 6).frame(width: 140, height: 22)
                }
                .foregroundStyle(Color(.tertiarySystemFill))
                .frame(height: 80)
                .card()
            }
            Text("Loading your workspace…").font(.footnote).foregroundStyle(.secondary)
        }
    }
}

struct CategoryIcon: View {
    let name: String
    var tint = Color.primary

    var body: some View {
        Image(name).resizable().scaledToFit().frame(width: 19, height: 19)
            .foregroundStyle(tint)
            .frame(width: 36, height: 36)
            .background(Color(.tertiarySystemFill), in: .circle)
            .accessibilityHidden(true)
    }
}

struct EntryList: View {
    let entries: [Entry]
    let accounts: [Account]
    var showsDate = false
    @State private var selected: Entry?

    var body: some View {
        VStack(spacing: 0) {
            ForEach(entries) { entry in
                Button { selected = entry } label: { row(entry) }.buttonStyle(.plain)
                if entry.id != entries.last?.id { Divider() }
            }
        }
        .padding(.vertical, -12)
        .card()
        .sheet(item: $selected) { TransactionDetailView(entry: $0, account: account(for: $0)) }
    }

    private func account(for entry: Entry) -> Account? { accounts.first { $0.id == entry.accountId } }

    private func row(_ entry: Entry) -> some View {
        let payment = entry.kind == "payment" || entry.kind == "transfer"
        let credit = entry.amountMinor < 0
        return HStack(spacing: 12) {
            CategoryIcon(name: payment ? "icon-bank" : SpendingCategory.named(entry.category).icon,
                         tint: payment ? .accentColor : .primary)
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.merchant).lineLimit(1)
                Text(subtitle(entry)).font(.footnote).foregroundStyle(entry.pending ? Color.orange : .secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            Text(Format.money(entry.amountMinor, currency: entry.currency))
                .foregroundStyle(credit ? Color.green : payment ? .secondary : .primary)
        }
        .padding(.vertical, 10)
        .contentShape(.rect)
    }

    private func subtitle(_ entry: Entry) -> String {
        let accountName = account(for: entry).map { $0.isCard ? "Card" : $0.kindName }
        let labels = ["payment": "Credit card payment", "transfer": "Transfer", "refund": "Refund", "income": "Income"]
        var first = labels[entry.kind] ?? SpendingCategory.named(entry.category).name
        if entry.source == "manual" { first = "Manual" }
        if entry.pending { first = "Pending" }
        if entry.possibleDuplicate == true { first = "Possible duplicate" }
        return [first, showsDate ? Format.day(entry.reportingDate) : accountName].compactMap { $0 }.joined(separator: " · ")
    }
}

struct AccountCard: View {
    let account: Account

    var body: some View {
        VStack {
            HStack(alignment: .top) {
                Text(account.name).font(.headline).lineLimit(1)
                Spacer()
                Text(Format.money(account.shownBalance, currency: account.currency)).font(.title3.weight(.semibold))
            }
            Spacer()
            HStack(alignment: .bottom) {
                Text("\(account.kindName) \(account.maskedName)").font(.subheadline)
                Spacer()
                Text(account.balanceLabel).font(.caption)
            }
        }
        .foregroundStyle(account.isSavings ? Color(red: 0.08, green: 0.08, blue: 0.10) : .white)
        .padding(16)
        .frame(minHeight: 96)
        .background(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing), in: .rect(cornerRadius: 20))
    }

    private var colors: [Color] {
        func rgb(_ r: Double, _ g: Double, _ b: Double) -> Color { Color(red: r / 255, green: g / 255, blue: b / 255) }
        if account.isCard { return [rgb(28, 74, 184), rgb(13, 28, 87)] }
        if account.isSavings { return [rgb(219, 222, 229), rgb(153, 161, 173)] }
        return [rgb(59, 61, 69), rgb(23, 23, 28)]
    }
}

struct DetailRows: View {
    let rows: [(String, String)]

    var body: some View {
        VStack(spacing: 0) {
            ForEach(rows.indices, id: \.self) { index in
                HStack {
                    Text(rows[index].0)
                    Spacer()
                    Text(rows[index].1).foregroundStyle(.secondary).multilineTextAlignment(.trailing)
                }
                .padding(.vertical, 12)
                if index < rows.count - 1 { Divider() }
            }
        }
        .padding(.vertical, -12)
        .card()
    }
}

struct SheetScaffold<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    @ViewBuilder let content: Content

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) { content }.padding(16)
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { dismiss() }
                }
            }
        }
    }
}

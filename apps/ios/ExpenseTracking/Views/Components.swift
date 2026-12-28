import SwiftUI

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
            VStack(alignment: .leading, spacing: 10) {
                header
                if let overview = model.overview {
                    if let error = model.loadError {
                        Banner(title: "Could not refresh", text: error, color: Palette.red, action: "Retry") {
                            Task { await model.reload() }
                        }
                    }
                    content(overview)
                } else if let error = model.loadError {
                    EmptyPanel(title: "Could not load your workspace", text: error) {
                        Button("Try again") { Task { await model.reload() } }.buttonStyle(.solidPill)
                        Button("Sign out") { Task { await model.signOut() } }.buttonStyle(.pill)
                    }
                } else {
                    LoadingCards()
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 16)
        }
        .background(PageBackground())
        .refreshable { await model.changed() }
        .sheet(isPresented: $picking) { FilterSheet() }
        .sheet(isPresented: $adding) { AddTransactionView() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Text(title).font(.ui(32, 700)).tracking(-0.6).lineLimit(1).accessibilityAddTraits(.isHeader)
                Spacer()
                if showsAdd, model.accounts.contains(where: { $0.currency == "CAD" }) {
                    Button { adding = true } label: {
                        Image(systemName: "plus").font(.system(size: 20, weight: .medium)).foregroundStyle(.white)
                            .frame(width: 44, height: 44)
                            .background(Palette.ink, in: .circle)
                    }
                    .accessibilityLabel("Add transaction")
                }
            }
            .frame(minHeight: 46)
            if showsFilters, let overview = model.overview, !overview.wallet.accounts.isEmpty {
                HStack(spacing: 8) {
                    Button("\(Format.month(model.month ?? overview.month)) ▾") { picking = true }
                    Button("\(model.accounts.first { $0.id == model.account }?.name ?? "All accounts") ▾") { picking = true }
                }
                .buttonStyle(.pill)
            }
        }
        .padding(.bottom, 4)
    }
}

/// A bordered notice above the figures, with an optional action.
struct Banner: View {
    let title: String
    let text: String
    var color = Palette.ink
    var action: String?
    var perform: () -> Void = {}

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.ui(14, 700)).foregroundStyle(color)
            Text(text).font(.ui(12)).foregroundStyle(Palette.muted)
            if let action {
                Button(action, action: perform).buttonStyle(.pill).padding(.top, 6)
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(color))
        .accessibilityElement(children: .contain)
    }
}

struct EmptyPanel<Actions: View>: View {
    let title: String
    let text: String
    @ViewBuilder let actions: Actions

    var body: some View {
        VStack(spacing: 10) {
            Text(title).font(.ui(20, 800)).multilineTextAlignment(.center)
            Text(text).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
            actions
        }
        .frame(maxWidth: .infinity, minHeight: 360)
        .panel()
    }
}

struct LoadingCards: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(0..<3, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 12) {
                    Capsule().frame(width: 110, height: 12)
                    RoundedRectangle(cornerRadius: 6).frame(width: 220, height: 28)
                }
                .foregroundStyle(Palette.line)
                .frame(height: 92)
                .panel(horizontal: 20)
            }
            Text("Loading your workspace…").foregroundStyle(Palette.muted)
        }
    }
}

/// Heading line inside a panel, with a note or link on the right.
struct PanelHead: View {
    let title: String
    var note: String?
    var link: String?
    var perform: () -> Void = {}

    var body: some View {
        HStack {
            Text(title).font(.ui(13, 700)).foregroundStyle(Palette.muted).accessibilityAddTraits(.isHeader)
            Spacer()
            if let note { Text(note).font(.ui(12)).foregroundStyle(Palette.muted) }
            if let link {
                Button(link, action: perform).font(.ui(13, 600)).buttonStyle(.plain)
                    .frame(minHeight: 28).contentShape(.rect)
            }
        }
    }
}

struct Rule: View {
    var body: some View { Palette.rule.frame(height: 1) }
}

/// Transaction rows inside a panel. Tapping one opens its details.
struct EntryList: View {
    let entries: [Entry]
    let accounts: [Account]
    @State private var selected: Entry?

    var body: some View {
        LazyVStack(spacing: 0) {
            ForEach(entries) { entry in
                if entry.id != entries.first?.id { Rule() }
                Button { selected = entry } label: { row(entry) }.buttonStyle(.plain)
            }
        }
        .sheet(item: $selected) { entry in
            TransactionDetailView(entry: entry, account: accounts.first { $0.id == entry.accountId })
        }
    }

    private func row(_ entry: Entry) -> some View {
        let account = accounts.first { $0.id == entry.accountId }?.name ?? "Archived account"
        let detail = [Format.day(entry.reportingDate), entry.flag ?? entry.label, account].joined(separator: " · ")
        return HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.merchant).font(.ui(15, 600)).lineLimit(1)
                Text(detail).font(.ui(12)).lineLimit(1)
                    .foregroundStyle(entry.pending || entry.possibleDuplicate == true ? Palette.amber : Palette.muted)
            }
            Spacer(minLength: 8)
            Text(entry.signedAmount).font(.ui(15, 700)).monospacedDigit()
                .foregroundStyle(entry.isMovement ? Palette.muted : entry.amountMinor < 0 ? Palette.green : Palette.ink)
        }
        .frame(minHeight: 50)
        .contentShape(.rect)
    }
}

/// The white account summary shown inside sheets.
struct AccountCard: View {
    let account: Account

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(account.name).font(.ui(15, 700)).lineLimit(1)
                Spacer()
                Text(account.ending).font(.ui(12)).foregroundStyle(Palette.muted)
            }
            Text(Format.money(account.shownBalance, currency: account.currency)).font(.ui(26, 800)).tracking(-0.6)
            Text("\(account.balanceKind) · \(account.currency)").font(.ui(12)).foregroundStyle(Palette.muted)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .background(.white, in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(Palette.line))
    }
}

struct DetailRows: View {
    let rows: [(String, String)]

    var body: some View {
        VStack(spacing: 0) {
            ForEach(rows.indices, id: \.self) { index in
                Rule()
                HStack(spacing: 12) {
                    Text(rows[index].0).foregroundStyle(Palette.muted)
                    Spacer()
                    Text(rows[index].1).font(.ui(15, 700)).multilineTextAlignment(.trailing)
                }
                .frame(minHeight: 46)
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// Close button, centred title and an optional confirm button, above a scrolling body.
struct SheetScaffold<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    var confirm: (() -> Void)?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .semibold))
                        .frame(width: 44, height: 44)
                        .overlay(Circle().stroke(Palette.line))
                        .contentShape(.circle)
                }
                .accessibilityLabel("Close")
                Text(title).font(.ui(17, 800)).frame(maxWidth: .infinity).lineLimit(1).accessibilityAddTraits(.isHeader)
                if let confirm {
                    Button(action: confirm) {
                        Image(systemName: "checkmark").font(.system(size: 16, weight: .bold)).foregroundStyle(Palette.panel)
                            .frame(width: 44, height: 44)
                            .background(Palette.ink, in: .circle)
                    }
                    .accessibilityLabel("Apply")
                } else {
                    Color.clear.frame(width: 44, height: 44)
                }
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 16).padding(.top, 20).padding(.bottom, 12)
            ScrollView {
                VStack(alignment: .leading, spacing: 12) { content }
                    .padding(.horizontal, 16).padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(Palette.panel)
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(28)
    }
}

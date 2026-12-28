import SwiftUI

struct OverviewView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Screen(title: "Overview") { data in
            if data.wallet.accounts.isEmpty, data.recent.isEmpty {
                EmptyPanel(title: "No accounts yet", text: "Connect a bank to see your balances and spending here.") {
                    Button("Open Accounts") { model.tab = .accounts }.buttonStyle(.solidPill)
                }
            } else {
                if model.importing {
                    Banner(title: "Importing transactions", text: "Accounts may appear before their history is ready.")
                }
                if data.wallet.connections.contains(where: { ["error", "reauth_required"].contains($0.status) }) {
                    Banner(title: "Some connections could not sync", text: "Balances may be out of date.",
                           color: Palette.amber, action: "Review accounts") { model.tab = .accounts }
                }
                StatCards(data: data)
                if let trend = data.trend, !trend.isEmpty { TrendPanel(trend: trend) }
                DonutPanel(data: data)
                VStack(alignment: .leading, spacing: 4) {
                    PanelHead(title: "Recent expenses", link: "See all") { model.showActivity() }
                    if data.recent.isEmpty {
                        Text("No posted expenses this month.").foregroundStyle(Palette.muted)
                            .frame(maxWidth: .infinity).padding(.vertical, 20)
                    } else {
                        EntryList(entries: data.recent, accounts: data.wallet.accounts)
                    }
                }
                .panel()
            }
        }
    }
}

/// The same four figures as the web app, with the same rules for when a total is unavailable.
private struct StatCards: View {
    let data: Overview

    var body: some View {
        VStack(spacing: 10) {
            spent
            if let account = data.account.flatMap({ id in data.wallet.accounts.first { $0.id == id } }) {
                pair(
                    Stat(label: account.isCard ? "Card balance" : "\(account.balanceKind) balance",
                         value: Format.money(account.shownBalance, currency: account.currency), fill: Palette.panel) { Text(account.name) },
                    Stat(label: "Purchases", value: "\(data.count)", fill: Palette.mist) { Text("Posted this month") }
                )
                Stat(label: "Average purchase", value: Format.money(data.average), fill: Palette.stone) { Text("Refunds not included") }
            } else {
                totals
            }
        }
    }

    @ViewBuilder private var totals: some View {
        let cad = data.wallet.accounts.filter { $0.currency == "CAD" }
        let cards = cad.filter(\.isCard)
        let savingsAccounts = cad.filter(\.isSavings)
        let savings: Int? = !savingsAccounts.isEmpty && savingsAccounts.allSatisfy { $0.currentBalanceMinor != nil }
            ? savingsAccounts.compactMap(\.currentBalanceMinor).reduce(0, +) : nil
        let deposits: Int? = savingsAccounts.isEmpty ? data.available
            : data.available.flatMap { chequing in savings.map { chequing + $0 } }
        let owed: Int? = cards.isEmpty ? 0 : data.cardBalance
        let name = savingsAccounts.isEmpty ? "Chequing" : "Chequing and savings"
        let cardNote = cards.isEmpty ? "No cards connected" : cards.count > 2 ? "Across \(cards.count) cards"
            : cards.map { "\($0.name) \(Format.money($0.currentBalanceMinor))" }.joined(separator: " · ")
        let cash: Int? = deposits.flatMap { total in owed.map { total - $0 } }

        pair(
            Stat(label: "Cash after cards", value: Format.money(cash), fill: Palette.panel) { Text("\(name), less cards") },
            Stat(label: "Cards owed", value: Format.money(owed), fill: Palette.stone) { Text(cardNote) }
        )
        Stat(label: name, value: Format.money(deposits), fill: Palette.mist) {
            Text(savingsAccounts.isEmpty ? "Available balance"
                 : "Chequing \(Format.money(data.available)) · Savings \(Format.money(savings))")
        }
    }

    private var spent: some View {
        Stat(label: "Spent in \(Format.monthName(data.month))", value: Format.money(data.net), fill: Palette.ink, large: true) {
            change
        }
    }

    @ViewBuilder private var change: some View {
        let previous = Format.monthName(Format.previousMonth(data.month))
        if let prior = data.priorNet, prior > 0 {
            let ratio = Double(data.net - prior) / Double(prior)
            if ratio == 0 {
                Text("Same as \(previous)")
            } else {
                HStack(spacing: 6) {
                    Text("\(ratio < 0 ? "↓" : "↑") \(abs(ratio).formatted(.percent.precision(.fractionLength(0...1))))")
                        .font(.ui(12, 700))
                        .padding(.horizontal, 8).padding(.vertical, 2)
                        .background(ratio < 0 ? Palette.greenTint : Palette.amberTint, in: .capsule)
                        .foregroundStyle(ratio < 0 ? Palette.green : Palette.amber)
                    Text("vs \(previous)")
                }
            }
        } else {
            Text("No \(previous) spending to compare")
        }
    }

    private func pair(_ left: some View, _ right: some View) -> some View {
        HStack(spacing: 10) {
            left.frame(maxHeight: .infinity)
            right.frame(maxHeight: .infinity)
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

private struct Stat<Note: View>: View {
    let label: String
    let value: String
    let fill: Color
    var large = false
    @ViewBuilder let note: Note

    var body: some View {
        let soft = fill == Palette.ink ? Palette.hex(0xC4C4BF) : fill == Palette.panel ? Palette.muted : Palette.hex(0x454542)
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.ui(12.5, 700)).foregroundStyle(soft)
            Text(value).font(.ui(large ? 28 : 22, 700)).tracking(-0.5).lineLimit(1).minimumScaleFactor(0.6)
                .contentTransition(.numericText())
            Spacer(minLength: 0)
            Line().stroke(soft.opacity(0.35), style: StrokeStyle(lineWidth: 1, dash: [4, 3])).frame(height: 1)
            note.font(.ui(12)).foregroundStyle(soft)
        }
        .foregroundStyle(fill == Palette.ink ? Palette.paper : Palette.ink)
        .frame(maxHeight: .infinity, alignment: .top)
        .panel(fill, horizontal: large ? 20 : 16, vertical: large ? 18 : 14)
        .accessibilityElement(children: .combine)
    }
}

private struct Line: Shape {
    func path(in rect: CGRect) -> Path {
        Path { $0.move(to: CGPoint(x: 0, y: rect.midY)); $0.addLine(to: CGPoint(x: rect.maxX, y: rect.midY)) }
    }
}

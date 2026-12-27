import SwiftUI

struct OverviewView: View {
    @Environment(AppModel.self) private var model
    @Binding var tab: AppTab

    var body: some View {
        Screen(title: "Overview") { data in
            if data.wallet.accounts.isEmpty {
                VStack(spacing: 10) {
                    CategoryIcon(name: "icon-bank", tint: .accentColor)
                    Text("No accounts yet").font(.title3.bold())
                    Text("Connect a bank to see your balances and spending here.")
                        .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button("Connect account") { tab = .accounts }.buttonStyle(.borderedProminent)
                }
                .frame(maxWidth: .infinity)
                .card(24)
            } else {
                if data.wallet.connections.contains(where: { $0.status == "syncing" }) {
                    Notice(title: "Importing transactions", text: "Accounts may appear before their history is ready.", color: .accentColor)
                }
                if data.wallet.connections.contains(where: { ["error", "reauth_required"].contains($0.status) }) {
                    Button { tab = .accounts } label: {
                        Notice(title: "A connection could not sync", text: "Balances below may be out of date. Review accounts →", color: .orange)
                    }
                    .buttonStyle(.plain)
                }
                balances(data)
                spending(data)
                HStack {
                    Text("Recent expenses").font(.headline)
                    Spacer()
                    Button("See all") { tab = .activity }.font(.subheadline)
                }
                if data.recent.isEmpty {
                    Text("No posted expenses this month.").font(.subheadline).card()
                } else {
                    EntryList(entries: data.recent, accounts: data.wallet.accounts, showsDate: true)
                }
            }
        }
    }

    private func balances(_ data: Overview) -> some View {
        let selected = data.wallet.accounts.first { $0.id == model.account }
        let savings = data.wallet.accounts.filter { $0.isSavings && $0.currency == "CAD" }
        let savingsTotal = savings.allSatisfy { $0.currentBalanceMinor != nil }
            ? savings.compactMap(\.currentBalanceMinor).reduce(0, +) : nil
        let label = selected.map { $0.isCard ? "Current card balance" : $0.isSavings ? "Savings balance" : "Available balance" }
        return VStack(alignment: .leading, spacing: 4) {
            Text(label ?? "Available in chequing").font(.subheadline).foregroundStyle(.secondary)
            Text(Format.money(selected == nil ? data.available : selected?.shownBalance)).font(.largeTitle.bold())
            if selected == nil, !savings.isEmpty || data.cardBalance != nil {
                Divider()
                HStack(alignment: .top, spacing: 16) {
                    if !savings.isEmpty { figure("Savings", savingsTotal) }
                    if data.cardBalance != nil { figure("Card balance", data.cardBalance) }
                }
                .padding(.vertical, 4)
            }
        }
        .card()
    }

    private func figure(_ label: String, _ cents: Int?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.footnote).foregroundStyle(.secondary)
            Text(Format.money(cents)).font(.title3.weight(.semibold))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func spending(_ data: Overview) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Net spending").font(.subheadline).foregroundStyle(.secondary)
            Text(Format.money(data.net)).font(.title.bold())
            comparison(data)
            DailyChart(month: data.month, daily: data.daily)
        }
        .card()
    }

    private func comparison(_ data: Overview) -> some View {
        let previous = previousMonthName(data.month)
        var text = "Prior month comparison unavailable"
        var color = Color.secondary
        if let prior = data.priorNet, prior > 0 {
            let change = Double(data.net - prior) / Double(prior) * 100
            if abs(change) < 0.05 {
                text = "Same as \(previous)"
            } else {
                text = String(format: "%.1f%% %@ than %@", abs(change), change < 0 ? "less" : "more", previous)
                color = change < 0 ? .green : .orange
            }
        }
        if data.count > 0 { text += " · \(data.count) purchases · \(Format.money(data.average)) avg" }
        return Text(text).font(.footnote).foregroundStyle(color)
    }

    private func previousMonthName(_ month: String) -> String {
        guard let start = Format.date(month + "-01") else { return "the previous month" }
        return Format.monthName(String(Format.dayString(start.addingTimeInterval(-10 * 86400)).prefix(7)))
    }
}

struct DailyChart: View {
    let month: String
    let daily: [String: Int]

    var body: some View {
        let days = dayCount
        let values = (1...days).map { daily[String(format: "%@-%02d", month, $0)] ?? 0 }
        let top = max(values.max() ?? 0, 1)
        VStack(spacing: 6) {
            HStack(alignment: .bottom, spacing: 3) {
                ForEach(values.indices, id: \.self) { index in
                    RoundedRectangle(cornerRadius: 2)
                        .fill(values[index] > 0 ? Color.accentColor : Color(.tertiarySystemFill))
                        .frame(height: max(2, 80 * CGFloat(values[index]) / CGFloat(top)))
                }
            }
            .frame(height: 88, alignment: .bottom)
            HStack {
                Text(label(1))
                Spacer()
                Text(label(16))
                Spacer()
                Text(label(days))
            }
            .font(.caption).foregroundStyle(.secondary)
        }
        .accessibilityElement()
        .accessibilityLabel("Daily spending for \(Format.month(month))")
    }

    private var dayCount: Int {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        guard let start = Format.date(month + "-01") else { return 31 }
        return calendar.range(of: .day, in: .month, for: start)?.count ?? 31
    }

    private func label(_ day: Int) -> String { Format.day(String(format: "%@-%02d", month, day)) }
}

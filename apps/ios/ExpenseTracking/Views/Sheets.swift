import SwiftUI

struct FilterSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var month = ""
    @State private var account: String?

    var body: some View {
        SheetScaffold(title: "Filters", confirm: apply) {
            section("Month") {
                ForEach(model.overview?.months ?? [], id: \.self) { value in
                    choice(Format.month(value), detail: nil, selected: month == value) { month = value }
                }
            }
            section("Account") {
                choice("All accounts", detail: nil, selected: account == nil) { account = nil }
                ForEach(model.accounts.sorted) { item in
                    choice(item.name, detail: "\(item.kindName) · \(item.ending)", selected: account == item.id) { account = item.id }
                }
            }
        }
        .onAppear {
            month = model.overview?.month ?? ""
            account = model.account
        }
    }

    private func apply() {
        let picked = (month, account)
        dismiss()
        Task { await model.select(month: picked.0, account: picked.1) }
    }

    private func section(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            PanelHead(title: title).padding(.bottom, 6)
            content()
        }
        .padding(.bottom, 4)
    }

    private func choice(_ title: String, detail: String?, selected: Bool, action: @escaping () -> Void) -> some View {
        VStack(spacing: 0) {
            Rule()
            Button(action: action) {
                HStack(spacing: 8) {
                    Text(title).lineLimit(1)
                    if let detail { Text(detail).font(.ui(12)).foregroundStyle(Palette.muted).lineLimit(1) }
                    Spacer()
                    if selected { Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)) }
                }
                .frame(minHeight: 46)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(selected ? .isSelected : [])
        }
    }
}

struct TransactionDetailView: View {
    let entry: Entry
    let account: Account?

    var body: some View {
        SheetScaffold(title: entry.merchant) {
            if let account { AccountCard(account: account) }
            DetailRows(rows: rows)
        }
    }

    private var rows: [(String, String)] {
        let activity = ["payment": "Credit card payment", "transfer": "Transfer", "refund": "Refund", "income": "Income", "other": "Other activity"]
        var rows = [("Date", Format.day(entry.reportingDate)), ("Activity", activity[entry.kind] ?? "Purchase")]
        if ["purchase", "refund"].contains(entry.kind) { rows.append(("Category", SpendingCategory.named(entry.category).name)) }
        rows += [
            ("Account", account.map { "\($0.name) \($0.ending)" } ?? "Archived account"),
            ("Amount", Format.money(entry.amountMinor, currency: entry.currency)),
            ("Status", entry.pending ? "Pending" : "Posted"),
            ("Source", entry.source == "manual" ? "Manual purchase" : "Bank import"),
        ]
        if entry.possibleDuplicate == true { rows.append(("Review", "A similar imported transaction may already be present.")) }
        return rows
    }
}

struct AddTransactionView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var merchant = ""
    @State private var amount = ""
    @State private var date = Date()
    @State private var category = "housing"
    @State private var accountId = ""
    @State private var error: String?
    @State private var saving = false
    // One key per entry, so retrying a save cannot record the purchase twice.
    @State private var key = UUID().uuidString.lowercased()

    private var accounts: [Account] { model.accounts.filter { $0.currency == "CAD" }.sorted }

    private var cents: Int? {
        let text = amount.replacingOccurrences(of: ",", with: ".")
        guard text.wholeMatch(of: /\d{1,6}(\.\d{0,2})?/) != nil, let value = Decimal(string: text) else { return nil }
        let result = NSDecimalNumber(decimal: value * 100).intValue
        return (1...99_999_999).contains(result) ? result : nil
    }

    private var name: String { merchant.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        SheetScaffold(title: "Add a transaction") {
            field("Merchant") { TextField("", text: $merchant).accessibilityLabel("Merchant").fieldBox() }
            field("Amount (CAD)") {
                TextField("", text: $amount).keyboardType(.decimalPad).accessibilityLabel("Amount in Canadian dollars").fieldBox()
            }
            field("Date") {
                DatePicker("Date", selection: $date, in: ...Date(), displayedComponents: .date).labelsHidden().fieldBox()
            }
            field("Category") {
                Picker("Category", selection: $category) {
                    ForEach(SpendingCategory.all) { Text($0.name).tag($0.id) }
                }
                .labelsHidden().fieldBox()
            }
            field("Account") {
                Picker("Account", selection: $accountId) {
                    ForEach(accounts) { Text("\($0.name) · \($0.ending)").tag($0.id) }
                }
                .labelsHidden().fieldBox()
            }
            if let account = accounts.first(where: { $0.id == accountId }) { AccountCard(account: account) }
            if let error { Text(error).font(.ui(12)).foregroundStyle(Palette.red) }
            Button(saving ? "Saving…" : "Save transaction", action: save)
                .buttonStyle(.solidBlock)
                .disabled(saving || name.isEmpty || name.count > 80 || cents == nil || accountId.isEmpty)
        }
        .onAppear { if accountId.isEmpty { accountId = model.account ?? accounts.first?.id ?? "" } }
        .onChange(of: [merchant, amount, category, accountId, Format.dayString(date)]) { key = UUID().uuidString.lowercased() }
        .interactiveDismissDisabled(saving)
    }

    private func field(_ label: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.ui(12, 700)).foregroundStyle(Palette.muted)
            content()
        }
    }

    private func save() {
        guard let service = model.service, let cents else { return }
        saving = true
        error = nil
        let purchase = NewPurchase(accountId: accountId, date: Format.dayString(date), cents: cents,
                                   category: category, merchant: name, idempotencyKey: key)
        Task {
            do {
                try await service.add(purchase)
                // Show the month and account the purchase went into, as the web app does.
                await model.select(month: String(purchase.date.prefix(7)), account: model.account == nil ? nil : purchase.accountId)
                await model.changed()
                dismiss()
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }
}

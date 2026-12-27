import SwiftUI

struct FilterSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var month = ""
    @State private var account: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Month") {
                    ForEach(model.overview?.months ?? [], id: \.self) { value in
                        choice(Format.month(value), detail: nil, selected: month == value) { month = value }
                    }
                }
                Section("Account") {
                    choice("All accounts", detail: nil, selected: account == nil) { account = nil }
                    ForEach(model.overview?.wallet.accounts ?? []) { item in
                        choice(item.name, detail: item.maskedName, selected: account == item.id) { account = item.id }
                    }
                }
            }
            .navigationTitle("Filters")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Apply", systemImage: "checkmark") {
                        let picked = (month, account)
                        dismiss()
                        Task { await model.select(month: picked.0, account: picked.1) }
                    }
                }
            }
        }
        .onAppear {
            month = model.overview?.month ?? ""
            account = model.account
        }
    }

    private func choice(_ title: String, detail: String?, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Text(title).foregroundStyle(.primary)
                Spacer()
                if let detail { Text(detail).foregroundStyle(.secondary) }
                if selected { Image(systemName: "checkmark") }
            }
        }
        .tint(.primary)
    }
}

struct TransactionDetailView: View {
    let entry: Entry
    let account: Account?

    var body: some View {
        SheetScaffold(title: entry.merchant) {
            if let account { AccountCard(account: account) }
            DetailRows(rows: [
                ("Date", Format.day(entry.reportingDate)),
                ("Activity", entry.kind.capitalized),
                ("Category", SpendingCategory.named(entry.category).name),
                ("Account", account?.name ?? "—"),
                ("Amount", Format.money(entry.amountMinor, currency: entry.currency)),
                ("Status", entry.pending ? "Pending" : "Posted"),
                ("Source", entry.source.capitalized),
            ])
            Text("Card payments and transfers are excluded from spending.").font(.footnote).foregroundStyle(.secondary)
        }
    }
}

struct AddTransactionView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var merchant = ""
    @State private var amount = ""
    @State private var date = Date()
    @State private var category = "groceries"
    @State private var accountId = ""
    @State private var error: String?
    @State private var saving = false
    // One key per entry, so retrying a save cannot record the purchase twice.
    @State private var key = UUID().uuidString.lowercased()

    private var accounts: [Account] { (model.overview?.wallet.accounts ?? []).filter { $0.currency == "CAD" } }

    private var cents: Int? {
        let text = amount.replacingOccurrences(of: ",", with: ".")
        guard text.wholeMatch(of: /\d{1,6}(\.\d{0,2})?/) != nil, let value = Decimal(string: text) else { return nil }
        let result = NSDecimalNumber(decimal: value * 100).intValue
        return (1...99_999_999).contains(result) ? result : nil
    }

    private var name: String { merchant.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        SheetScaffold(title: "Add a transaction") {
            VStack(spacing: 12) {
                TextField("Merchant", text: $merchant)
                Divider()
                TextField("Amount (CAD)", text: $amount).keyboardType(.decimalPad)
                Divider()
                DatePicker("Date", selection: $date, in: ...Date(), displayedComponents: .date)
            }
            .card()
            VStack {
                Picker("Category", selection: $category) {
                    ForEach(SpendingCategory.all) { Text($0.name).tag($0.id) }
                }
                Divider()
                Picker("Account", selection: $accountId) {
                    ForEach(accounts) { Text($0.name).tag($0.id) }
                }
            }
            .pickerStyle(.navigationLink)
            .card()
            if let account = accounts.first(where: { $0.id == accountId }) { AccountCard(account: account) }
            if let error { Text(error).font(.footnote).foregroundStyle(.red) }
            Button(action: save) {
                Text(saving ? "Saving…" : "Save transaction").fontWeight(.semibold).frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large)
            .disabled(saving || name.isEmpty || name.count > 80 || cents == nil || accountId.isEmpty)
        }
        .onAppear { if accountId.isEmpty { accountId = model.account ?? accounts.first?.id ?? "" } }
        .onChange(of: [merchant, amount, category, accountId, Format.dayString(date)]) { key = UUID().uuidString.lowercased() }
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
                await model.changed()
                dismiss()
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }
}

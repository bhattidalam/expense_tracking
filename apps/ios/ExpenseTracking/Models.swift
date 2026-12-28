import Foundation

struct Account: Codable, Identifiable, Hashable {
    let id: String
    let connectionId: String?
    let name: String
    let mask: String?
    let type: String
    let subtype: String?
    let currency: String
    let availableBalanceMinor: Int?
    let currentBalanceMinor: Int?
    let balanceAt: String?

    var isCard: Bool { type == "credit" }
    var isSavings: Bool { type == "depository" && subtype == "savings" }
    var isChequing: Bool { type == "depository" && subtype == "checking" }
    var kindName: String { isChequing ? "Chequing" : isCard ? "Credit card" : isSavings ? "Savings" : subtype ?? "Account" }
    var ending: String { mask.map { "••\($0)" } ?? "Unmasked account" }
    var shownBalance: Int? { isChequing ? availableBalanceMinor : currentBalanceMinor }
    var balanceKind: String { isChequing ? "Available" : isCard ? "Owed" : "Current" }
    var rank: Int { isChequing ? 0 : isSavings ? 1 : isCard ? 3 : 2 }
}

extension [Account] {
    var sorted: [Account] { enumerated().sorted { ($0.element.rank, $0.offset) < ($1.element.rank, $1.offset) }.map(\.element) }
}

struct Connection: Codable, Identifiable, Hashable {
    let id: String
    let institutionName: String
    let status: String
    let lastSuccessfulSyncAt: String?
}

struct Wallet: Codable {
    var accounts: [Account]
    var connections: [Connection]
}

struct Entry: Codable, Identifiable, Hashable {
    let id: String
    let accountId: String?
    let reportingDate: String
    let amountMinor: Int
    let currency: String
    let merchant: String
    let category: String
    let pending: Bool
    let kind: String
    let source: String
    let possibleDuplicate: Bool?

    var isMovement: Bool { kind == "payment" || kind == "transfer" }
    var label: String {
        let labels = ["payment": "Card payment", "transfer": "Transfer", "refund": "Refund", "income": "Income", "other": "Other activity"]
        return labels[kind] ?? SpendingCategory.named(category).name
    }
    var flag: String? { pending ? "Pending" : possibleDuplicate == true ? "Possible duplicate" : source == "manual" ? "Manual" : nil }

    /// Money out reads as negative and money in as positive; moves between your own accounts carry no sign.
    var signedAmount: String {
        let amount = Format.money(abs(amountMinor), currency: currency)
        if isMovement || amountMinor == 0 { return amount }
        return (amountMinor > 0 ? "−" : "+") + amount
    }
}

struct Overview: Codable {
    let month: String
    let account: String?
    let today: String
    let months: [String]
    let wallet: Wallet
    let net: Int
    let daily: [String: Int]
    let breakdown: [String: Int]
    let count: Int
    let average: Int
    let available: Int?
    let cardBalance: Int?
    let priorNet: Int?
    let priorBreakdown: [String: Int]?
    let trend: [TrendPoint]?
    let recent: [Entry]
}

struct TrendPoint: Codable, Hashable {
    let month: String
    let net: Int
}

struct EntryPage: Codable {
    let transactions: [Entry]
    let nextCursor: String?
}

struct NewPurchase: Encodable {
    let accountId: String
    let date: String
    let cents: Int
    let category: String
    let merchant: String
    let idempotencyKey: String
}

struct SpendingCategory: Identifiable {
    let id: String
    let name: String

    static let all = [
        SpendingCategory(id: "housing", name: "Housing"),
        SpendingCategory(id: "groceries", name: "Groceries"),
        SpendingCategory(id: "food", name: "Food & drink"),
        SpendingCategory(id: "transport", name: "Transport"),
        SpendingCategory(id: "shopping", name: "Shopping"),
        SpendingCategory(id: "subscriptions", name: "Subscriptions"),
        SpendingCategory(id: "other", name: "Other"),
    ]

    static func named(_ id: String) -> SpendingCategory { all.first { $0.id == id } ?? all[6] }
}

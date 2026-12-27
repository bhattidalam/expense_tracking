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
    var isSavings: Bool { subtype == "savings" }
    var kindName: String { isCard ? "Credit card" : isSavings ? "Savings" : "Chequing" }
    var shownBalance: Int? { isCard || isSavings ? currentBalanceMinor : availableBalanceMinor }
    var balanceLabel: String { (isCard || isSavings ? "Current " : "Available ") + currency }
    var maskedName: String { mask.map { "··\($0)" } ?? "" }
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
}

struct Overview: Codable {
    let month: String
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
    let recent: [Entry]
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
    let icon: String

    static let all = [
        SpendingCategory(id: "housing", name: "Housing", icon: "icon-home"),
        SpendingCategory(id: "groceries", name: "Groceries", icon: "icon-basket"),
        SpendingCategory(id: "food", name: "Food & drink", icon: "icon-coffee"),
        SpendingCategory(id: "transport", name: "Transport", icon: "icon-car"),
        SpendingCategory(id: "shopping", name: "Shopping", icon: "icon-bag"),
        SpendingCategory(id: "subscriptions", name: "Subscriptions", icon: "icon-play"),
        SpendingCategory(id: "other", name: "Other", icon: "icon-receipt"),
    ]

    static func named(_ id: String) -> SpendingCategory { all.first { $0.id == id } ?? all[6] }
}

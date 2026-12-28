#if DEBUG
import Foundation

/// The made-up data from the approved design. Launch with `-demo` to use it.
final class DemoService: ExpenseService {
    private let accounts = [
        Account(id: "chq", connectionId: "bank", name: "Everyday Chequing", mask: "4821", type: "depository", subtype: "checking",
                currency: "CAD", availableBalanceMinor: 324816, currentBalanceMinor: 330261, balanceAt: "2026-12-27T13:00:00Z"),
        Account(id: "sav", connectionId: "bank", name: "High Interest Savings", mask: "9034", type: "depository", subtype: "savings",
                currency: "CAD", availableBalanceMinor: 1260000, currentBalanceMinor: 1260000, balanceAt: "2026-12-27T13:00:00Z"),
        Account(id: "visa", connectionId: "bank", name: "Cash Back Visa", mask: "7715", type: "credit", subtype: "credit card",
                currency: "CAD", availableBalanceMinor: nil, currentBalanceMinor: 84237, balanceAt: "2026-12-27T13:00:00Z"),
    ]

    private var entries = [
        DemoService.entry("1", "chq", "2026-12-26", 645, "Harbour Coffee", "food", pending: true),
        DemoService.entry("2", "visa", "2026-12-26", 6418, "Maple Market", "groceries"),
        DemoService.entry("3", "visa", "2026-12-24", 5000, "Metro Transit", "transport"),
        DemoService.entry("4", "chq", "2026-12-23", 50000, "Card payment", "other", kind: "payment"),
        DemoService.entry("5", "visa", "2026-12-22", -4000, "Northwind Apparel", "shopping", kind: "refund"),
        DemoService.entry("6", "chq", "2026-12-22", 1800, "Farmers Stall", "groceries", source: "manual"),
    ]

    private static func entry(_ id: String, _ account: String, _ date: String, _ cents: Int, _ merchant: String, _ category: String,
                              kind: String = "purchase", source: String = "plaid", pending: Bool = false) -> Entry {
        Entry(id: id, accountId: account, reportingDate: date, amountMinor: cents, currency: "CAD", merchant: merchant,
              category: category, pending: pending, kind: kind, source: source, possibleDuplicate: nil)
    }

    func overview(month: String?, account: String?) async throws -> Overview {
        let month = month ?? "2026-12"
        let empty = month != "2026-12"
        let heights = [800, 64, 112, 0, 176, 88, 48, 240, 32, 0, 144, 72, 216, 40, 96, 0, 168, 64, 112, 128, 24, 48, 0, 192, 20, 248]
        var daily: [String: Int] = [:]
        if !empty {
            for (index, height) in heights.enumerated() where height > 0 {
                daily[String(format: "2026-12-%02d", index + 1)] = height * 100
            }
        }
        return Overview(
            month: month, account: account, today: "2026-12-27", months: ["2026-12", "2026-11", "2026-10", "2026-09"],
            wallet: Wallet(accounts: accounts, connections: [
                Connection(id: "bank", institutionName: "Northbank", status: "connected", lastSuccessfulSyncAt: "2026-12-27T13:00:00Z"),
            ]),
            net: empty ? 0 : 247118, daily: daily,
            breakdown: empty ? [:] : ["housing": 145000, "groceries": 41236, "shopping": 21420, "food": 18640,
                                      "transport": 12875, "subscriptions": 4697, "other": 3250],
            count: empty ? 0 : 27, average: empty ? 0 : 9301, available: 324816, cardBalance: 84237,
            priorNet: empty ? nil : 263452,
            priorBreakdown: empty ? nil : ["housing": 145000, "groceries": 52010, "shopping": 30115, "food": 17020,
                                           "transport": 11800, "subscriptions": 4697, "other": 2810],
            trend: [("2026-07", 291000), ("2026-08", 325400), ("2026-09", 268800), ("2026-10", 342100),
                    ("2026-11", 263452), (month, empty ? 0 : 247118)].map { TrendPoint(month: $0.0, net: $0.1) },
            recent: empty ? [] : entries.filter { $0.kind == "purchase" && !$0.pending }
        )
    }

    func transactions(month: String, account: String?, category: String?, query: String, cursor: String?) async throws -> EntryPage {
        EntryPage(transactions: entries.filter {
            $0.reportingDate.hasPrefix(month) && (account == nil || $0.accountId == account)
                && (category == nil || $0.category == category)
                && (query.isEmpty || $0.merchant.localizedCaseInsensitiveContains(query))
        }, nextCursor: nil)
    }

    func add(_ purchase: NewPurchase) async throws {
        entries.insert(Self.entry(purchase.idempotencyKey, purchase.accountId, purchase.date, purchase.cents,
                                  purchase.merchant, purchase.category, source: "manual"), at: 0)
    }

    func sync(connection: String) async throws {}

    func disconnect(connection: String) async throws {
        throw ServiceError(message: "Demo data cannot be disconnected.")
    }
}
#endif

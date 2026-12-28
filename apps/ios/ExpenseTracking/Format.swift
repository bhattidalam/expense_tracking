import Foundation

enum Format {
    /// Matches the web app: a plain "$" for dollars, two decimals unless asked for whole amounts.
    static func money(_ cents: Int?, currency: String = "CAD", whole: Bool = false) -> String {
        guard let cents else { return "Unavailable" }
        var style = Decimal.FormatStyle.Currency(code: currency, locale: Locale(identifier: "en_CA")).presentation(.narrow)
        if whole { style = style.precision(.fractionLength(0)) }
        return (Decimal(cents) / 100).formatted(style)
    }

    /// Six figures and up would crowd the chart, so they are shortened there.
    static func chartMoney(_ cents: Int) -> String {
        if abs(cents) < 10_000_000 { return money(cents, whole: true) }
        return (cents < 0 ? "-$" : "$") + (Double(abs(cents)) / 100).formatted(
            .number.notation(.compactName).precision(.fractionLength(0...1)).locale(Locale(identifier: "en_CA")))
    }

    private static func formatter(_ pattern: String, utc: Bool = true) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        if utc { formatter.timeZone = TimeZone(identifier: "UTC") }
        formatter.dateFormat = pattern
        return formatter
    }

    static func date(_ value: String) -> Date? { formatter("yyyy-MM-dd").date(from: value) }
    static func dayString(_ date: Date) -> String { formatter("yyyy-MM-dd", utc: false).string(from: date) }
    static func day(_ value: String) -> String { date(value).map { formatter("MMM d").string(from: $0) } ?? value }
    static func month(_ value: String) -> String { date(value + "-01").map { formatter("MMMM yyyy").string(from: $0) } ?? value }
    static func monthName(_ value: String) -> String { date(value + "-01").map { formatter("MMMM").string(from: $0) } ?? value }
    static func shortMonth(_ value: String) -> String { date(value + "-01").map { formatter("MMM").string(from: $0) } ?? value }

    static func previousMonth(_ value: String) -> String {
        let parts = value.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 2 else { return value }
        let (year, month) = parts[1] == 1 ? (parts[0] - 1, 12) : (parts[0], parts[1] - 1)
        return String(format: "%04d-%02d", year, month)
    }

    static func timestamp(_ value: String?) -> String? {
        guard let value else { return nil }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let parsed = iso.date(from: value) ?? {
            iso.formatOptions = [.withInternetDateTime]
            return iso.date(from: value)
        }()
        return parsed.map { formatter("MMM d, h:mm a", utc: false).string(from: $0) }
    }
}

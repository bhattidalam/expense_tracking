import Foundation

enum Format {
    static func money(_ cents: Int?, currency: String = "CAD") -> String {
        guard let cents else { return "—" }
        return (Decimal(cents) / 100).formatted(.currency(code: currency).locale(Locale(identifier: "en_CA")))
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
    static func longDay(_ value: String) -> String { date(value).map { formatter("EEEE, MMM d").string(from: $0) } ?? value }
    static func month(_ value: String) -> String { date(value + "-01").map { formatter("MMMM yyyy").string(from: $0) } ?? value }
    static func monthName(_ value: String) -> String { date(value + "-01").map { formatter("MMMM").string(from: $0) } ?? value }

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

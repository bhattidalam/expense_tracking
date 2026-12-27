import SwiftUI

struct CategoriesView: View {
    var body: some View {
        Screen(title: "Categories", showsAdd: false) { data in
            let rows = SpendingCategory.all
                .map { ($0, data.breakdown[$0.id] ?? 0) }
                .filter { $0.1 != 0 }
                .sorted { $0.1 > $1.1 }
            if rows.isEmpty {
                Text("No posted expenses this month.").font(.headline).frame(maxWidth: .infinity).card()
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    Text("\(Format.money(data.net)) in net spending").font(.headline)
                    ForEach(rows, id: \.0.id) { category, cents in
                        row(category, cents, share: data.net > 0 ? max(0, Double(cents) / Double(data.net)) : 0)
                    }
                }
                .card()
            }
        }
    }

    private func row(_ category: SpendingCategory, _ cents: Int, share: Double) -> some View {
        HStack(spacing: 12) {
            CategoryIcon(name: category.icon)
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(category.name)
                    Spacer()
                    Text(Format.money(cents))
                }
                .font(.subheadline)
                GeometryReader { proxy in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color(.tertiarySystemFill))
                        Capsule().fill(Color.accentColor).frame(width: max(6, proxy.size.width * min(share, 1)))
                    }
                }
                .frame(height: 6)
                Text(share.formatted(.percent.precision(.fractionLength(1)))).font(.caption).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

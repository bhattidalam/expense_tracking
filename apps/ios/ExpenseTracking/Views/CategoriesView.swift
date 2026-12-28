import SwiftUI

struct CategoriesView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Screen(title: "Categories", showsAdd: false) { data in
            let rows = data.categoryAmounts.filter { $0.cents != 0 || ($0.prior ?? 0) != 0 }
            let largest = max(1, rows.map(\.cents).max() ?? 0)
            VStack(alignment: .leading, spacing: 0) {
                Text("\(Format.money(data.net)) in net spending").font(.ui(22, 700)).tracking(-0.4)
                Text((data.priorBreakdown == nil ? "" : "Compared with \(Format.monthName(Format.previousMonth(data.month))) · ")
                     + "select a category to see its activity")
                    .font(.ui(12)).foregroundStyle(Palette.muted).padding(.bottom, 10)
                if rows.isEmpty {
                    Rule()
                    Text("No posted expenses this month.").foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity).padding(.vertical, 28)
                }
                ForEach(rows.indices, id: \.self) { index in
                    Rule()
                    Button { model.showActivity(category: rows[index].category.id) } label: {
                        row(rows[index], shade: Palette.shades[index], net: data.net, largest: largest)
                    }
                    .buttonStyle(.plain)
                }
            }
            .panel()
        }
    }

    private func row(_ entry: (category: SpendingCategory, cents: Int, prior: Int?), shade: Color, net: Int, largest: Int) -> some View {
        let change = entry.prior.map { entry.cents - $0 }
        return VStack(spacing: 6) {
            HStack(spacing: 10) {
                Text(entry.category.name).font(.ui(15, 700)).lineLimit(1)
                Spacer()
                Text(Format.money(entry.cents)).font(.ui(15, 700))
            }
            GeometryReader { proxy in
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 3).fill(Palette.rule)
                    RoundedRectangle(cornerRadius: 3).fill(shade)
                        .frame(width: proxy.size.width * Double(max(0, entry.cents)) / Double(largest))
                }
            }
            .frame(height: 8)
            HStack {
                Text(net > 0 ? (Double(entry.cents) / Double(net)).formatted(.percent.precision(.fractionLength(1))) : "")
                    .foregroundStyle(Palette.muted)
                Spacer()
                if let change {
                    Text(change == 0 ? "no change" : (change < 0 ? "−" : "+") + Format.money(abs(change)))
                        .foregroundStyle(change < 0 ? Palette.green : change > 0 ? Palette.amber : Palette.muted)
                }
            }
            .font(.ui(12))
        }
        .padding(.vertical, 10)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

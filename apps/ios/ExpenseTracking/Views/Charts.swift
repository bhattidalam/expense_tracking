import SwiftUI

/// Six months of net spending: a bar for each month with a line across the tops.
struct TrendPanel: View {
    let trend: [TrendPoint]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            PanelHead(title: "Monthly spending", note: "Last six months")
            Canvas { context, size in draw(context, size) }
                .frame(height: 170)
        }
        .panel()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Monthly spending. " + trend.map { "\(Format.month($0.month)): \(Format.money($0.net))" }.joined(separator: ", "))
    }

    /// A round step that keeps the axis to a few lines.
    private func axisStep(_ span: Double) -> Double {
        let rough = span / 2.5
        let power = pow(10, floor(log10(rough)))
        return [1, 2, 2.5, 5, 10].map { $0 * power }.first { $0 >= rough } ?? rough
    }

    private func draw(_ context: GraphicsContext, _ size: CGSize) {
        let values = trend.map { Double($0.net) }
        let highest = max(0, values.max() ?? 0)
        let lowest = min(0, values.min() ?? 0)
        let step = axisStep(highest - lowest == 0 ? 100_000 : highest - lowest)
        let top = max(step, (highest / step).rounded(.up) * step)
        let bottom = (lowest / step).rounded(.down) * step

        let left: CGFloat = 42
        let plot = CGRect(x: left, y: 20, width: size.width - left, height: size.height - 42)
        let column = plot.width / CGFloat(trend.count)
        func x(_ index: Int) -> CGFloat { plot.minX + (CGFloat(index) + 0.5) * column }
        func y(_ value: Double) -> CGFloat { plot.minY + CGFloat((top - value) / (top - bottom)) * plot.height }
        func label(_ string: String, _ weight: CGFloat, _ color: Color, at point: CGPoint, anchor: UnitPoint = .center) {
            context.draw(Text(string).font(.ui(11, weight)).foregroundStyle(color), at: point, anchor: anchor)
        }

        for tick in stride(from: bottom, through: top + step / 2, by: step) {
            var line = Path()
            line.move(to: CGPoint(x: 0, y: y(tick)))
            line.addLine(to: CGPoint(x: size.width, y: y(tick)))
            context.stroke(line, with: .color(Palette.hex(0xD6D6D2)), style: StrokeStyle(lineWidth: 1, dash: [3, 4]))
            label(Format.chartMoney(Int(tick)), 500, Palette.muted, at: CGPoint(x: 0, y: y(tick) - 2), anchor: .bottomLeading)
        }

        let width = min(26, column * 0.5)
        for (index, value) in values.enumerated() {
            let last = index == values.count - 1
            let rect = CGRect(x: x(index) - width / 2, y: min(y(value), y(0)), width: width, height: abs(y(value) - y(0)))
            let bar = Path(roundedRect: rect, cornerRadius: min(width, rect.height) / 2)
            if last {
                context.fill(bar, with: .color(Palette.ink))
            } else if rect.height > 0 {
                context.drawLayer { layer in
                    layer.clip(to: bar)
                    layer.fill(bar, with: .color(Palette.hex(0xF1F1EF)))
                    for offset in stride(from: -rect.height, through: rect.width, by: 7) {
                        var hatch = Path()
                        hatch.move(to: CGPoint(x: rect.minX + offset, y: rect.maxY))
                        hatch.addLine(to: CGPoint(x: rect.minX + offset + rect.height, y: rect.minY))
                        layer.stroke(hatch, with: .color(Palette.hex(0xC9C9C5)), lineWidth: 2)
                    }
                }
            }
        }

        var line = Path()
        for (index, value) in values.enumerated() {
            let point = CGPoint(x: x(index), y: y(value))
            if index == 0 { line.move(to: point) } else { line.addLine(to: point) }
        }
        context.stroke(line, with: .color(Palette.ink), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))

        for (index, value) in values.enumerated() {
            let last = index == values.count - 1
            let radius: CGFloat = last ? 6 : 4.5
            let dot = Path(ellipseIn: CGRect(x: x(index) - radius, y: y(value) - radius, width: radius * 2, height: radius * 2))
            context.fill(dot, with: .color(last ? Palette.ink : Palette.panel))
            context.stroke(dot, with: .color(Palette.ink), lineWidth: 2)
            label(Format.chartMoney(trend[index].net), last ? 800 : 600, last ? Palette.ink : Palette.muted,
                  at: CGPoint(x: x(index), y: y(value) - 14))
            label(Format.shortMonth(trend[index].month), last ? 800 : 500, last ? Palette.ink : Palette.muted,
                  at: CGPoint(x: x(index), y: size.height - 8))
        }
    }
}

extension Overview {
    private func priorAmount(_ id: String) -> Int? { priorBreakdown.map { $0[id] ?? 0 } }

    /// Category amounts, largest first.
    var categoryAmounts: [(category: SpendingCategory, cents: Int, prior: Int?)] {
        SpendingCategory.all.enumerated()
            .map { ($0.offset, $0.element, breakdown[$0.element.id] ?? 0, priorAmount($0.element.id)) }
            .sorted { ($0.2, $1.0) > ($1.2, $0.0) }
            .map { ($0.1, $0.2, $0.3) }
    }
}

struct DonutPanel: View {
    @Environment(AppModel.self) private var model
    let data: Overview

    var body: some View {
        let amounts = data.categoryAmounts.filter { $0.cents > 0 }
        let total = amounts.reduce(0) { $0 + $1.cents }
        VStack(alignment: .leading, spacing: 10) {
            PanelHead(title: "Categories", link: "See all") { model.tab = .categories }
            if let first = amounts.first {
                HStack(alignment: .center, spacing: 16) {
                    ring(amounts, total: total)
                        .overlay {
                            VStack(spacing: 0) {
                                Text("\(Int((Double(first.cents) / Double(total) * 100).rounded()))%").font(.ui(20, 800))
                                Text(first.category.name).font(.ui(11)).foregroundStyle(Palette.muted).lineLimit(1)
                            }
                            .padding(.horizontal, 20)
                        }
                        .frame(width: 124, height: 124)
                        .accessibilityHidden(true)
                    VStack(spacing: 0) {
                        ForEach(amounts.indices, id: \.self) { index in
                            Button { model.showActivity(category: amounts[index].category.id) } label: {
                                HStack(spacing: 7) {
                                    Circle().fill(Palette.shades[index]).frame(width: 9, height: 9)
                                    Text(amounts[index].category.name).font(.ui(12)).lineLimit(1)
                                    Spacer(minLength: 4)
                                    Text(Format.money(amounts[index].cents, whole: true)).font(.ui(12, 700))
                                }
                                .frame(minHeight: 26)
                                .contentShape(.rect)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            } else {
                Text("No posted expenses this month.").foregroundStyle(Palette.muted)
                    .frame(maxWidth: .infinity).padding(.vertical, 20)
            }
        }
        .panel()
    }

    private func ring(_ amounts: [(category: SpendingCategory, cents: Int, prior: Int?)], total: Int) -> some View {
        var start = 0.0
        let slices = amounts.map { entry in
            let share = Double(entry.cents) / Double(total)
            defer { start += share }
            return (from: start, to: start + max(0.002, share - 0.008))
        }
        return ZStack {
            ForEach(slices.indices, id: \.self) { index in
                Circle().trim(from: slices[index].from, to: slices[index].to)
                    .stroke(Palette.shades[index], lineWidth: 16)
                    .rotationEffect(.degrees(-90))
            }
        }
        .padding(8)
    }
}

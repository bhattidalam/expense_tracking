import SwiftUI

enum AppTab: String, CaseIterable {
    case overview, activity, accounts, categories

    var title: String { rawValue.capitalized }
    var symbol: String {
        switch self {
        case .overview: "square.grid.2x2"
        case .activity: "list.bullet"
        case .accounts: "creditcard"
        case .categories: "chart.pie"
        }
    }

    static var initial: AppTab {
        #if DEBUG
        // Lets screenshots open a given tab: -tab accounts
        if let name = UserDefaults.standard.string(forKey: "tab"), let tab = AppTab(rawValue: name) { return tab }
        #endif
        return .overview
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        TabView(selection: $model.tab) {
            ForEach(AppTab.allCases, id: \.self) { tab in
                Group {
                    switch tab {
                    case .overview: OverviewView()
                    case .activity: ActivityView()
                    case .accounts: AccountsView()
                    case .categories: CategoriesView()
                    }
                }
                .toolbarVisibility(.hidden, for: .tabBar)
                .safeAreaInset(edge: .bottom, spacing: 0) { TabBar(selection: $model.tab) }
                .tag(tab)
            }
        }
        // While a bank is importing, look again every few seconds, as the web app does.
        .task(id: model.importing) {
            while model.importing, !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                if !Task.isCancelled { await model.changed() }
            }
        }
    }
}

private struct TabBar: View {
    @Binding var selection: AppTab

    var body: some View {
        HStack(spacing: 0) {
            ForEach(AppTab.allCases, id: \.self) { tab in
                let active = tab == selection
                Button { selection = tab } label: {
                    VStack(spacing: 3) {
                        Image(systemName: tab.symbol).font(.system(size: 18, weight: .medium))
                        Text(tab.title).font(.ui(11, 700)).dynamicTypeSize(...DynamicTypeSize.large)
                    }
                    .foregroundStyle(active ? Palette.ink : Palette.hex(0xB9B9B5))
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(active ? Palette.panel : .clear, in: .capsule)
                    .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(active ? .isSelected : [])
            }
        }
        .padding(5)
        .background(Palette.ink, in: .capsule)
        .shadow(color: .black.opacity(0.3), radius: 14, y: 10)
        .padding(.horizontal, 16)
        .padding(.top, 8)
    }
}

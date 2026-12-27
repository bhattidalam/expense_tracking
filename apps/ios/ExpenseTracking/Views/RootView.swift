import SwiftUI

enum AppTab: String { case overview, activity, accounts, categories }

struct RootView: View {
    @Environment(AppModel.self) private var model
    @State private var tab = RootView.initialTab

    private static var initialTab: AppTab {
        #if DEBUG
        // Lets screenshots open a given tab: -tab accounts
        if let name = UserDefaults.standard.string(forKey: "tab"), let tab = AppTab(rawValue: name) { return tab }
        #endif
        return .overview
    }

    var body: some View {
        TabView(selection: $tab) {
            Tab("Overview", image: "icon-grid", value: AppTab.overview) { OverviewView(tab: $tab) }
            Tab("Activity", image: "icon-list", value: AppTab.activity) { ActivityView() }
            Tab("Accounts", image: "icon-bank", value: AppTab.accounts) { AccountsView() }
            Tab("Categories", image: "icon-pie", value: AppTab.categories) { CategoriesView() }
        }
    }
}

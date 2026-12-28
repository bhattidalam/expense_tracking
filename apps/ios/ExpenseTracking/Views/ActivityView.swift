import SwiftUI

struct ActivityView: View {
    @Environment(AppModel.self) private var model
    @State private var entries: [Entry] = []
    @State private var nextCursor: String?
    @State private var error: String?
    @State private var loading = true
    @State private var loadingMore = false

    private var requestKey: String {
        [model.overview?.month, model.account, model.category, model.query, String(model.revision)]
            .map { $0 ?? "" }.joined(separator: "|")
    }

    var body: some View {
        @Bindable var model = model
        Screen(title: "Activity") { data in
            TextField("Search by merchant", text: $model.query)
                .autocorrectionDisabled().submitLabel(.search)
                .fieldBox(radius: 22)
            Menu {
                Button("All categories") { model.category = nil }
                ForEach(SpendingCategory.all) { item in Button(item.name) { model.category = item.id } }
            } label: {
                Text("\(model.category.map { SpendingCategory.named($0).name } ?? "All categories") ▾")
            }
            .buttonStyle(.pill)

            if let error {
                Banner(title: "Could not load activity", text: error, color: Palette.red, action: "Retry") {
                    Task { await load() }
                }
            }
            if loading {
                Text("Loading transactions…").foregroundStyle(Palette.muted).frame(maxWidth: .infinity).panel(vertical: 28)
            } else if entries.isEmpty, error == nil {
                EmptyPanel(title: "No activity for these filters", text: "Try another merchant, category or month.") {
                    if model.category != nil || !model.query.isEmpty {
                        Button("Clear search and category") { model.category = nil; model.query = "" }.buttonStyle(.solidPill)
                    }
                }
            } else if !entries.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    EntryList(entries: entries, accounts: data.wallet.accounts)
                    Rule()
                    Text("Card payments and transfers are excluded from spending.").font(.ui(12)).foregroundStyle(Palette.muted)
                    if nextCursor != nil {
                        Button(loadingMore ? "Loading…" : "Load more") { Task { await loadMore() } }
                            .buttonStyle(.pill).disabled(loadingMore)
                    }
                }
                .panel()
            }
        }
        .scrollDismissesKeyboard(.immediately)
        .task(id: requestKey) { await load() }
    }

    private func page(cursor: String?) async throws -> EntryPage? {
        guard let service = model.service, let month = model.overview?.month else { return nil }
        return try await service.transactions(month: month, account: model.account, category: model.category,
                                              query: model.query.trimmingCharacters(in: .whitespaces), cursor: cursor)
    }

    private func load() async {
        loading = true
        entries = []
        nextCursor = nil
        error = nil
        do {
            // Wait for typing to pause. A newer request cancels this one.
            if !model.query.isEmpty { try await Task.sleep(for: .milliseconds(300)) }
            guard let result = try await page(cursor: nil) else { return }
            try Task.checkCancellation()
            entries = result.transactions
            nextCursor = result.nextCursor
        } catch {
            if Task.isCancelled { return }
            self.error = error.localizedDescription
        }
        loading = false
    }

    private func loadMore() async {
        let key = requestKey
        loadingMore = true
        defer { loadingMore = false }
        do {
            guard let result = try await page(cursor: nextCursor), key == requestKey else { return }
            entries += result.transactions
            nextCursor = result.nextCursor
        } catch {
            if key == requestKey { self.error = error.localizedDescription }
        }
    }
}

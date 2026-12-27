import SwiftUI

struct ActivityView: View {
    @Environment(AppModel.self) private var model
    @State private var query = ""
    @State private var category: String?
    @State private var entries: [Entry] = []
    @State private var nextCursor: String?
    @State private var error: String?
    @State private var loading = true
    @State private var loadingMore = false

    private var requestKey: String {
        [model.overview?.month, model.account, category, query, String(model.revision)].map { $0 ?? "" }.joined(separator: "|")
    }

    var body: some View {
        Screen(title: "Activity") { data in
            HStack {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("Search by merchant", text: $query).autocorrectionDisabled().submitLabel(.search)
            }
            .padding(.horizontal, 14).padding(.vertical, 9)
            .background(Color(.tertiarySystemFill), in: .capsule)

            Menu {
                Button("All categories") { category = nil }
                ForEach(SpendingCategory.all) { item in Button(item.name) { category = item.id } }
            } label: {
                Text("\(category.map { SpendingCategory.named($0).name } ?? "All categories") ▾")
            }
            .buttonStyle(.bordered).buttonBorderShape(.capsule)

            if let error { Notice(title: "Could not load activity", text: error, color: .orange) }

            if loading {
                ProgressView().frame(maxWidth: .infinity)
            } else if entries.isEmpty, error == nil {
                VStack(spacing: 10) {
                    Text("No activity for these filters").font(.headline)
                    if category != nil || !query.isEmpty {
                        Button("Clear search and category") { category = nil; query = "" }.buttonStyle(.bordered)
                    }
                }
                .frame(maxWidth: .infinity)
                .card()
            } else {
                LazyVStack(alignment: .leading, spacing: 8) {
                    ForEach(days, id: \.self) { day in
                        Text(Format.longDay(day)).font(.footnote).foregroundStyle(.secondary)
                        EntryList(entries: entries.filter { $0.reportingDate == day }, accounts: data.wallet.accounts)
                    }
                    if nextCursor != nil {
                        Button(loadingMore ? "Loading…" : "Load more") { Task { await loadMore() } }
                            .disabled(loadingMore)
                            .frame(maxWidth: .infinity)
                    }
                }
            }
        }
        .task(id: requestKey) { await load() }
    }

    private var days: [String] { Set(entries.map(\.reportingDate)).sorted(by: >) }

    private func page(cursor: String?) async throws -> EntryPage? {
        guard let service = model.service, let month = model.overview?.month else { return nil }
        return try await service.transactions(month: month, account: model.account, category: category, query: query, cursor: cursor)
    }

    private func load() async {
        loading = true
        entries = []
        nextCursor = nil
        error = nil
        do {
            // Wait for typing to pause. A newer request cancels this one.
            if !query.isEmpty { try await Task.sleep(for: .milliseconds(300)) }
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

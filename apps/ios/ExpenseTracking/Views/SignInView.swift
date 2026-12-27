import SwiftUI

struct SignInView: View {
    @Environment(AppModel.self) private var model
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Image(systemName: "chart.bar.fill")
                    .font(.title.weight(.bold)).foregroundStyle(.black)
                    .frame(width: 60, height: 60)
                    .background(.white, in: .rect(cornerRadius: 14))
                    .accessibilityHidden(true)
                Text("Expense Tracking").font(.largeTitle.bold())
                Text("Sign in to review your connected accounts and expenses.")
                    .font(.subheadline).foregroundStyle(.secondary)

                VStack(spacing: 12) {
                    TextField("Email", text: $email)
                        .textContentType(.username).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    Divider()
                    SecureField("Password", text: $password)
                        .textContentType(.password)
                        .onSubmit(signIn)
                }
                .card()

                if let error { Text(error).font(.footnote).foregroundStyle(.red) }

                Button(action: signIn) {
                    Text(busy ? "Signing in…" : "Sign in").fontWeight(.semibold).frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .buttonBorderShape(.capsule)
                .controlSize(.large)
                .disabled(busy || email.isEmpty || password.isEmpty)
            }
            .padding(16)
            .padding(.top, 80)
        }
        .background(Color(.systemGroupedBackground))
    }

    private func signIn() {
        guard !busy, !email.isEmpty, !password.isEmpty else { return }
        busy = true
        error = nil
        Task {
            do {
                try await model.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password)
            } catch let failure as URLError {
                error = failure.localizedDescription
            } catch {
                self.error = "Sign-in failed. Check your email and password."
            }
            busy = false
        }
    }
}

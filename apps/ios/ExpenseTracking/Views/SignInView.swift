import SwiftUI

struct SignInView: View {
    @Environment(AppModel.self) private var model
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Expense Tracking").font(.ui(32, 700)).tracking(-0.6).accessibilityAddTraits(.isHeader)
                Text("Sign in to review your connected accounts and expenses.").foregroundStyle(Palette.muted)
                field("Email") {
                    TextField("", text: $email)
                        .textContentType(.username).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("Email")
                        .fieldBox()
                }
                field("Password") {
                    SecureField("", text: $password)
                        .textContentType(.password)
                        .onSubmit(signIn)
                        .accessibilityLabel("Password")
                        .fieldBox()
                        // Urbanist draws very small password dots, so use the system font for them.
                        .font(.system(size: 20))
                }
                if let error { Text(error).font(.ui(13)).foregroundStyle(Palette.red) }
                Button(busy ? "Signing in…" : "Sign in", action: signIn)
                    .buttonStyle(.solidBlock)
                    .disabled(busy || email.isEmpty || password.isEmpty)
            }
            .padding(24)
            .padding(.top, 90)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Palette.panel)
    }

    private func field(_ label: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.ui(12, 600)).foregroundStyle(Palette.muted)
            content()
        }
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

import CoreText
import SwiftUI
import UIKit

/// The web app's approved design: light, black and white, Urbanist. Values match apps/web/app/app.css.
enum Palette {
    static let ink = hex(0x121212)
    static let muted = hex(0x5C5C59)
    static let line = hex(0xD3D3CF)
    static let rule = hex(0xE9E9E6)
    static let panel = hex(0xFCFCFB)
    static let canvas = hex(0xEFEFED)
    static let green = hex(0x1B5E4A)
    static let greenTint = hex(0xD5EEE4)
    static let amber = hex(0x85580A)
    static let amberTint = hex(0xF6E7C8)
    static let red = hex(0xB23A24)
    static let mist = hex(0xE2E2DE)
    static let stone = hex(0xD2D2CD)
    static let paper = hex(0xF6F6F4)
    /// Darkest for the largest amount.
    static let shades = [0x121212, 0x3F3F3C, 0x636360, 0x85857F, 0xA6A6A1, 0xC2C2BD, 0xD9D9D4].map(hex)

    static func hex(_ value: Int) -> Color {
        Color(red: Double(value >> 16 & 0xFF) / 255, green: Double(value >> 8 & 0xFF) / 255, blue: Double(value & 0xFF) / 255)
    }
}

enum Urbanist {
    static func register() {
        guard let url = Bundle.main.url(forResource: "Urbanist", withExtension: "ttf") else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }
}

extension Font {
    /// One variable font file covers every weight, and the size follows the person's text setting.
    static func ui(_ size: CGFloat, _ weight: CGFloat = 500) -> Font {
        let descriptor = UIFontDescriptor(fontAttributes: [
            .name: "Urbanist-Regular",
            UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String): [0x7767_6874: weight],
        ])
        return Font(UIFontMetrics.default.scaledFont(for: UIFont(descriptor: descriptor, size: size)))
    }
}

struct PageBackground: View {
    var body: some View {
        ZStack {
            Palette.canvas
            RadialGradient(colors: [Palette.hex(0xE1E1DE), .clear], center: .topLeading, startRadius: 0, endRadius: 520)
            RadialGradient(colors: [Palette.hex(0xF9F9F7), .clear], center: .bottomTrailing, startRadius: 0, endRadius: 560)
        }
        .ignoresSafeArea()
    }
}

extension View {
    func panel(_ fill: Color = Palette.panel, horizontal: CGFloat = 16, vertical: CGFloat = 14) -> some View {
        padding(.horizontal, horizontal).padding(.vertical, vertical)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(fill, in: .rect(cornerRadius: 22))
            .shadow(color: .black.opacity(0.08), radius: 16, y: 12)
    }

    /// A white text box with a hairline border.
    func fieldBox(radius: CGFloat = 14) -> some View {
        font(.ui(16, 600))
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
            .background(.white, in: .rect(cornerRadius: radius))
            .overlay(RoundedRectangle(cornerRadius: radius).stroke(Palette.line))
    }
}

struct PillButtonStyle: ButtonStyle {
    enum Kind { case outline, solid, danger }
    var kind = Kind.outline
    var block = false
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.ui(block ? 16 : 14, kind == .solid ? 800 : kind == .danger ? 700 : 500))
            .foregroundStyle(kind == .solid ? Palette.panel : kind == .danger ? Palette.red : Palette.ink)
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(maxWidth: block ? .infinity : nil, minHeight: block ? 50 : 44)
            .background(kind == .solid ? Palette.ink : .clear, in: .capsule)
            .overlay(Capsule().stroke(kind == .solid ? Palette.ink : kind == .danger ? Palette.red : Palette.line))
            .contentShape(.capsule)
            .opacity(enabled ? (configuration.isPressed ? 0.7 : 1) : 0.45)
    }
}

extension ButtonStyle where Self == PillButtonStyle {
    static var pill: PillButtonStyle { PillButtonStyle() }
    static var solidPill: PillButtonStyle { PillButtonStyle(kind: .solid) }
    static var dangerPill: PillButtonStyle { PillButtonStyle(kind: .danger) }
    static var solidBlock: PillButtonStyle { PillButtonStyle(kind: .solid, block: true) }
}

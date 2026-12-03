import SwiftUI
import UIKit

private let letterRows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"].map { $0.map(String.init) }
private let numberRows = ["1234567890", "-/:;()$&@\"", ".,?!'"].map { $0.map(String.init) }
private let symbolRows = ["[]{}#%^*+=", "_\\|~<>€£¥•", ".,?!'"].map { $0.map(String.init) }

/// The whole keyboard (docs/phone-keyboard.md): the brand blue bar on top (search, Ask HandsFreeOS, and the button
/// that switches between the templates and links and the letters), then the templates and links, the letters, a
/// search, a question and its answer, or the emoji.
struct KeyboardView: View {
  @ObservedObject var model: KeyboardModel

  static func topHeight(landscape: Bool) -> CGFloat { landscape ? 46 : 54 }

  static func bodyHeight(landscape: Bool) -> CGFloat { landscape ? 168 : 236 }

  static func height(landscape: Bool) -> CGFloat { topHeight(landscape: landscape) + bodyHeight(landscape: landscape) }

  /// The buttons along the bottom of the templates and links.
  static func tabHeight(landscape: Bool) -> CGFloat { landscape ? 40 : 48 }

  var body: some View {
    let palette = model.palette
    let height = Self.bodyHeight(landscape: model.landscape)
    VStack(spacing: 0) {
      TopBar(model: model, palette: palette)
        .frame(height: Self.topHeight(landscape: model.landscape))
      ZStack(alignment: .bottom) {
        panel(palette: palette, height: height)
        if let note = model.note {
          NoteBanner(text: note, palette: palette) { model.dismissNote() }
            .padding(.bottom, lifted ? Self.tabHeight(landscape: model.landscape) + 6 : 6)
        }
      }
      .frame(height: height)
      .clipped()
    }
    .frame(maxWidth: .infinity)
    .background(palette.tray)
  }

  /// Over the buttons along the bottom, where there are some: under the templates and links, a result's details, an
  /// answer, and the emoji.
  private var lifted: Bool {
    guard model.asking == nil else { return false }
    if model.mode == .ask { return model.askStage != .typing }
    if model.mode == .emoji { return !model.emojiSearching }
    return model.mode == .content || model.picked != nil
  }

  @ViewBuilder
  private func panel(palette: Palette, height: CGFloat) -> some View {
    if model.asking != nil {
      Keys(model: model, palette: palette, rowHeight: (height - 8) / 4)
    } else if let row = model.picked {
      DetailPanel(model: model, row: row, palette: palette)
    } else {
      switch model.mode {
      case .keys:
        Keys(model: model, palette: palette, rowHeight: (height - 8) / 4)
      case .content:
        ContentPanel(model: model, palette: palette)
      case .search:
        SearchPanel(model: model, palette: palette, height: height)
      case .businesses:
        BusinessList(model: model, palette: palette)
      case .ask:
        AskPanel(model: model, palette: palette, height: height)
      case .emoji:
        EmojiPanel(model: model, palette: palette, height: height)
      }
    }
  }
}

// MARK: - The bar on top

private struct TopBar: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  private var words: KbWords? { model.words }

  var body: some View {
    HStack(spacing: 8) {
      if model.asking != nil {
        // A template's first name: typed with the letters below.
        HStack(spacing: 8) {
          Text(words?.askName ?? OwnWords.askName)
            .font(.system(size: 12, weight: .semibold))
            .foregroundColor(Color(hex: 0x2D69D8))
            .lineLimit(1)
            .fixedSize()
          Text(model.name.isEmpty ? " " : model.name)
            .font(.system(size: 16))
            .foregroundColor(Color(hex: 0x191D25))
            .lineLimit(1)
            .truncationMode(.head)
          Caret()
          Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 11).fill(Color.white))
        BarButton(label: words?.skip ?? OwnWords.skip, filled: false) { model.finishAsking(skip: true) }
        BarButton(label: words?.add ?? OwnWords.add, filled: true) { model.finishAsking(skip: false) }
      } else if let row = model.picked {
        PickedBar(model: model, row: row)
      } else if model.mode == .ask {
        AskBar(model: model, palette: palette)
      } else if model.mode == .search {
        HStack(spacing: 8) {
          Image(systemName: "magnifyingglass")
            .font(.system(size: 16, weight: .medium))
            .foregroundColor(Color(hex: 0x8A909A))
          if model.query.isEmpty {
            Caret()
            Text(searchLabel)
              .font(.system(size: 16))
              .foregroundColor(Color(hex: 0x8A909A))
              .lineLimit(1)
          } else {
            Text(model.query)
              .font(.system(size: 16))
              .foregroundColor(Color(hex: 0x191D25))
              .lineLimit(1)
              .truncationMode(.head)
            Caret()
          }
          Spacer(minLength: 0)
        }
        .padding(.horizontal, 11)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 11).fill(Color.white))
        BarButton(label: words?.cancel ?? OwnWords.cancel, filled: false) { model.cancelSearch() }
      } else if model.mode == .emoji {
        EmojiBar(model: model, palette: palette)
      } else if model.mode == .keys, !model.offered.isEmpty {
        // A shortcut is being typed on the letters ("/tha"): the templates it could be.
        ShortcutBar(model: model)
      } else {
        if let business = model.business, (model.data?.businesses.count ?? 0) > 1 {
          Button(action: { model.toggleBusinesses() }) {
            HStack(spacing: 2) {
              Text(initials(business.name))
                .font(.system(size: 13, weight: .bold))
              Image(systemName: "chevron.down")
                .font(.system(size: 11, weight: .bold))
            }
            .foregroundColor(model.mode == .businesses ? palette.accent : .white)
            .padding(.horizontal, 9)
            .frame(maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 11).fill(model.mode == .businesses ? Color.white : palette.field))
          }
          .buttonStyle(.plain)
          .accessibilityLabel("\(words?.switchBusiness ?? OwnWords.switchBusiness): \(business.name)")
        }
        Button(action: { model.startSearch() }) {
          HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
              .font(.system(size: 16, weight: .medium))
            Text(searchLabel)
              .font(.system(size: 16))
              .lineLimit(1)
              .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
          }
          .foregroundColor(Color.white.opacity(0.85))
          .padding(.horizontal, 11)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(RoundedRectangle(cornerRadius: 11).fill(palette.field))
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(searchLabel)
        // Ask HandsFreeOS, once the keyboard may go online (Settings → Phone keyboard in the app).
        if model.canAsk {
          Button(action: { model.startAsk() }) {
            Image(systemName: "sparkles")
              .font(.system(size: 19, weight: .regular))
              .foregroundColor(.white)
              .frame(width: 36)
              .frame(maxHeight: .infinity)
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityLabel(words?.ask ?? OwnWords.ask)
        }
        // Paste, while there are words copied: it types them where the cursor is.
        if model.canPaste {
          Button(action: { model.paste() }) {
            Image(systemName: "doc.on.clipboard")
              .font(.system(size: 19, weight: .regular))
              .foregroundColor(.white)
              .frame(width: 36)
              .frame(maxHeight: .infinity)
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityLabel(words?.paste ?? OwnWords.paste)
        }
        Button(action: {
          if model.mode == .keys { model.showContent() } else { model.showKeys() }
        }) {
          Group {
            if model.mode == .keys {
              BrandMark()
            } else {
              Image(systemName: "keyboard")
                .font(.system(size: 22, weight: .regular))
            }
          }
          .foregroundColor(.white)
          .frame(width: 46)
          .frame(maxHeight: .infinity)
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(
          model.mode == .keys ? (words?.toContent ?? OwnWords.toContent) : (words?.toLetters ?? OwnWords.toLetters))
      }
    }
    .padding(.horizontal, 8)
    .padding(.vertical, model.landscape ? 5 : 8)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(palette.bar)
  }

  /// What the search box says it searches: everything once the person turned that on (Settings → Phone keyboard),
  /// else the templates and links on this phone.
  private var searchLabel: String {
    model.online != nil ? (words?.searchAll ?? OwnWords.searchAll) : (words?.search ?? OwnWords.search)
  }

  /// "Lone Star HVAC" → "LS".
  private func initials(_ name: String) -> String {
    let letters = name.split(separator: " ").prefix(2).compactMap { $0.first }
    return letters.isEmpty ? "•" : String(letters).uppercased()
  }
}

/// The bar over a result's details: back to the results, what the result is, and the letters.
private struct PickedBar: View {
  @ObservedObject var model: KeyboardModel
  let row: KbSearchRow

  var body: some View {
    let words = model.words
    BarButton(label: words?.back ?? OwnWords.back, filled: false, systemImage: "chevron.left") {
      model.closePicked()
    }
    VStack(alignment: .leading, spacing: 0) {
      Text(row.title)
        .font(.system(size: 15, weight: .semibold))
        .foregroundColor(.white)
        .lineLimit(1)
      Text(row.what)
        .font(.system(size: 11.5))
        .foregroundColor(Color.white.opacity(0.8))
        .lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
    Button(action: { model.showKeys() }) {
      Image(systemName: "keyboard")
        .font(.system(size: 22, weight: .regular))
        .foregroundColor(.white)
        .frame(width: 46)
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(words?.toLetters ?? OwnWords.toLetters)
  }
}

/// The bar while a template's shortcut is typed on the letters: the templates it could be, the likeliest first. A tap
/// swaps what was typed for the template. The button to the templates and links stays at its end.
private struct ShortcutBar: View {
  @ObservedObject var model: KeyboardModel

  var body: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 6) {
        ForEach(model.offered) { template in
          Button(action: { model.expand(template) }) {
            HStack(spacing: 6) {
              Text(template.name)
                .font(.system(size: 14.5, weight: .semibold))
                .foregroundColor(Color(hex: 0x191D25))
                .lineLimit(1)
              if let shortcut = template.shortcut {
                Text("/\(shortcut)")
                  .font(.system(size: 12.5, weight: .medium))
                  .foregroundColor(Color(hex: 0x2D69D8))
                  .lineLimit(1)
                  .layoutPriority(1)
              }
            }
            .padding(.horizontal, 11)
            .frame(maxWidth: 260)
            .frame(maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 11).fill(Color.white))
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityLabel(template.shortcut.map { "\(template.name). /\($0)" } ?? template.name)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    Button(action: { model.showContent() }) {
      BrandMark()
        .foregroundColor(.white)
        .frame(width: 46)
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(model.words?.toContent ?? OwnWords.toContent)
  }
}

/// The HandsFreeOS mark (hfos-mark.png beside this file, white on clear): the button back to the templates and links.
private struct BrandMark: View {
  var body: some View {
    if let mark = UIImage(named: "hfos-mark") {
      Image(uiImage: mark.withRenderingMode(.alwaysTemplate))
        .resizable()
        .scaledToFit()
        .frame(width: 25, height: 25)
    } else {
      Image(systemName: "square.grid.2x2.fill")
        .font(.system(size: 20))
    }
  }
}

private struct Caret: View {
  var body: some View {
    RoundedRectangle(cornerRadius: 1)
      .fill(Color(hex: 0x2D69D8))
      .frame(width: 2, height: 20)
  }
}

private struct BarButton: View {
  let label: String
  let filled: Bool
  var systemImage: String? = nil
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 3) {
        if let systemImage {
          Image(systemName: systemImage)
            .font(.system(size: 13, weight: .bold))
        }
        Text(label)
          .font(.system(size: 15, weight: .semibold))
          .lineLimit(1)
      }
      .foregroundColor(filled ? Color(hex: 0x2D69D8) : Color.white.opacity(0.92))
      .padding(.horizontal, systemImage == nil ? 11 : 6)
      .frame(maxHeight: .infinity)
      .background(RoundedRectangle(cornerRadius: 11).fill(filled ? Color.white : Color.clear))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
  }
}

private struct NoteBanner: View {
  let text: String
  let palette: Palette
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Text(text)
        .font(.system(size: 13.5, weight: .medium))
        .foregroundColor(palette.warning)
        .lineLimit(4)
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 10).fill(palette.warningSoft))
        .shadow(color: palette.shadow, radius: 4, x: 0, y: 2)
    }
    .buttonStyle(.plain)
    .padding(.horizontal, 8)
  }
}

// MARK: - The templates and links

private struct ContentPanel: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    VStack(spacing: 0) {
      Group {
        if let message = model.unavailable {
          Message(text: message, palette: palette)
        } else if model.tab == .templates {
          TemplatesGrid(model: model, palette: palette)
        } else {
          LinksGrid(model: model, palette: palette)
        }
      }
      .frame(maxHeight: .infinity)
      TabBar(model: model, palette: palette)
        .frame(height: KeyboardView.tabHeight(landscape: model.landscape))
    }
  }
}

private struct TabBar: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    HStack(spacing: 0) {
      if model.showsGlobe {
        GlobeKey(palette: palette, model: model, plain: true)
          .frame(width: 44)
      }
      ForEach(KeyboardModel.Tab.allCases) { tab in
        TabButton(
          icon: icon(tab), label: label(tab), on: model.tab == tab, compact: model.landscape, palette: palette
        ) { model.showTab(tab) }
      }
      DeleteTab(model: model, palette: palette)
        .frame(width: 56)
    }
    .padding(.horizontal, 4)
    .overlay(Rectangle().fill(palette.divider).frame(height: 0.5), alignment: .top)
  }

  private func icon(_ tab: KeyboardModel.Tab) -> String {
    switch tab {
    case .templates: return "text.bubble"
    case .calendars: return "calendar"
    case .forms: return "list.clipboard"
    case .links: return "link"
    }
  }

  private func label(_ tab: KeyboardModel.Tab) -> String {
    let words = model.words
    switch tab {
    case .templates: return words?.templates ?? OwnWords.templates
    case .calendars: return words?.calendars ?? OwnWords.calendars
    case .forms: return words?.forms ?? OwnWords.forms
    case .links: return words?.links ?? OwnWords.links
    }
  }
}

private struct TabButton: View {
  let icon: String
  let label: String
  let on: Bool
  let compact: Bool
  let palette: Palette
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      VStack(spacing: 2) {
        Image(systemName: icon)
          .font(.system(size: compact ? 17 : 19, weight: on ? .semibold : .regular))
        Text(label)
          .font(.system(size: compact ? 9.5 : 10.5, weight: .semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .foregroundColor(on ? palette.accentText : palette.text2)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
    .accessibilityAddTraits(on ? .isSelected : [])
  }
}

/// Delete under the templates and links: once on the touch, then again and again while it's held.
private struct DeleteTab: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  @State private var down = false

  var body: some View {
    Image(systemName: "delete.left")
      .font(.system(size: 20, weight: .regular))
      .foregroundColor(palette.text)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(RoundedRectangle(cornerRadius: 8).fill(down ? palette.keyDown : Color.clear).padding(6))
      .contentShape(Rectangle())
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { _ in
            guard !down else { return }
            down = true
            model.startDelete()
          }
          .onEnded { _ in
            down = false
            model.stopDelete()
          }
      )
      .accessibilityElement()
      .accessibilityLabel("Delete")
      .accessibilityAddTraits(.isButton)
      .accessibilityAction {
        model.deleteBackward()
      }
  }
}

private struct TemplatesGrid: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    if model.business?.templates.isEmpty ?? true {
      Message(text: model.words?.noTemplates ?? OwnWords.noTemplates, palette: palette)
    } else {
      VStack(spacing: 0) {
        let folders = model.folders
        if !folders.isEmpty {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
              FolderChip(label: model.words?.all ?? OwnWords.all, on: model.folder == nil, palette: palette) {
                model.pickFolder(nil)
              }
              ForEach(folders, id: \.self) { folder in
                FolderChip(label: folder, on: model.folder == folder, palette: palette) { model.pickFolder(folder) }
              }
            }
            .padding(.horizontal, 8)
          }
          .frame(height: model.landscape ? 34 : 40)
        }
        ScrollView {
          LazyVGrid(columns: Grid.columns(landscape: model.landscape), spacing: 6) {
            ForEach(model.shownTemplates) { template in
              TemplateCard(template: template, model: model, palette: palette) { model.use(template) }
            }
          }
          .padding(.horizontal, 8)
          .padding(.top, folders.isEmpty ? 8 : 0)
          .padding(.bottom, 8)
        }
      }
    }
  }
}

private struct LinksGrid: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let links = model.links(for: model.tab)
    if links.isEmpty {
      Message(text: empty, palette: palette)
    } else {
      ScrollView {
        LazyVGrid(columns: Grid.columns(landscape: model.landscape), spacing: 6) {
          ForEach(links) { link in
            LinkCard(link: link, palette: palette) { model.use(link) }
          }
        }
        .padding(8)
      }
    }
  }

  private var empty: String {
    let words = model.words
    switch model.tab {
    case .calendars: return words?.noBooking ?? OwnWords.noBooking
    case .forms: return words?.noForms ?? OwnWords.noForms
    default: return words?.noLinks ?? OwnWords.noLinks
    }
  }
}

private enum Grid {
  static func columns(landscape: Bool) -> [GridItem] {
    Array(repeating: GridItem(.flexible(), spacing: 6), count: landscape ? 3 : 2)
  }
}

private struct FolderChip: View {
  let label: String
  let on: Bool
  let palette: Palette
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Text(label)
        .font(.system(size: 13.5, weight: .semibold))
        .foregroundColor(on ? palette.onAccent : palette.text)
        .lineLimit(1)
        .padding(.horizontal, 13)
        .frame(height: 28)
        .background(Capsule().fill(on ? palette.accent : palette.key))
        .shadow(color: on ? .clear : palette.shadow, radius: 0, x: 0, y: 1)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
    .accessibilityAddTraits(on ? .isSelected : [])
  }
}

/// A card: lifts a little darker while pressed, so a tap is felt.
private struct CardPress: ButtonStyle {
  let palette: Palette

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .background(
        RoundedRectangle(cornerRadius: 12)
          .fill(configuration.isPressed ? palette.keyDown : palette.key)
          .shadow(color: palette.shadow, radius: 0, x: 0, y: 1)
      )
  }
}

private struct TemplateCard: View {
  let template: KbTemplate
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  var width: CGFloat? = nil
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      VStack(alignment: .leading, spacing: 2) {
        HStack(alignment: .top, spacing: 4) {
          Text(template.name)
            .font(.system(size: 14.5, weight: .semibold))
            .foregroundColor(palette.text)
            .lineLimit(1)
          Spacer(minLength: 0)
          if template.asks {
            Image(systemName: "person")
              .font(.system(size: 12, weight: .semibold))
              .foregroundColor(palette.accentText)
          } else if template.channel == "email" {
            Image(systemName: "envelope")
              .font(.system(size: 12, weight: .semibold))
              .foregroundColor(palette.accentText)
          }
        }
        (shortcut + Text(template.preview))
          .font(.system(size: 12.5))
          .foregroundColor(palette.text2)
          .lineLimit(2)
          .multilineTextAlignment(.leading)
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 11)
      .padding(.vertical, 8)
      .frame(width: width, alignment: .topLeading)
      .frame(maxWidth: width == nil ? .infinity : nil, minHeight: 66, maxHeight: 66, alignment: .topLeading)
      .contentShape(Rectangle())
    }
    .buttonStyle(CardPress(palette: palette))
    .accessibilityLabel(accessibility)
  }

  /// What types it from the letters ("/thanks"), ahead of its first words.
  private var shortcut: Text {
    guard let own = template.shortcut else { return Text("") }
    return Text("/\(own)  ").fontWeight(.semibold).foregroundColor(palette.accentText)
  }

  private var accessibility: String {
    let words = model.words
    return [
      template.name,
      template.shortcut.map { "/\($0)" },
      template.asks ? (words?.asksName ?? OwnWords.asksName) : nil,
      template.channel == "email" ? (words?.email ?? OwnWords.email) : nil,
      template.preview,
    ].compactMap { $0 }.joined(separator: ". ")
  }
}

private struct LinkCard: View {
  let link: KbLink
  let palette: Palette
  var width: CGFloat? = nil
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 10) {
        Image(systemName: icon)
          .font(.system(size: 16, weight: .medium))
          .foregroundColor(palette.accentText)
          .frame(width: 34, height: 34)
          .background(RoundedRectangle(cornerRadius: 9).fill(palette.accentSoft))
        VStack(alignment: .leading, spacing: 1) {
          Text(link.name)
            .font(.system(size: 14.5, weight: .semibold))
            .foregroundColor(palette.text)
            .lineLimit(1)
          Text(detail)
            .font(.system(size: 12.5))
            .foregroundColor(palette.text2)
            .lineLimit(1)
            .truncationMode(.middle)
        }
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 10)
      .frame(width: width)
      .frame(maxWidth: width == nil ? .infinity : nil, minHeight: 56, maxHeight: 56)
      .contentShape(Rectangle())
    }
    .buttonStyle(CardPress(palette: palette))
    .accessibilityLabel("\(link.name). \(detail)")
  }

  private var icon: String {
    switch link.kind {
    case "booking": return "calendar"
    case "form": return "list.clipboard"
    case "review": return "star"
    case "website": return "globe"
    default: return "link"
    }
  }

  /// A form says what it is (Form, Survey, Quiz); anything else shows its address, without the https://.
  private var detail: String {
    if link.kind == "form" { return link.detail }
    var url = link.url
    for prefix in ["https://", "http://", "www."] where url.lowercased().hasPrefix(prefix) {
      url = String(url.dropFirst(prefix.count))
    }
    return url
  }
}

/// Something HandsFreeOS found: a customer, an invoice, an appointment. A tap shows what it can type.
private struct RowCard: View {
  let row: KbSearchRow
  let palette: Palette
  var width: CGFloat? = nil
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 10) {
        Image(systemName: icon)
          .font(.system(size: 16, weight: .medium))
          .foregroundColor(palette.accentText)
          .frame(width: 34, height: 34)
          .background(RoundedRectangle(cornerRadius: 9).fill(palette.accentSoft))
        VStack(alignment: .leading, spacing: 1) {
          Text(row.title)
            .font(.system(size: 14.5, weight: .semibold))
            .foregroundColor(palette.text)
            .lineLimit(1)
          Text(detail)
            .font(.system(size: 12.5))
            .foregroundColor(palette.text2)
            .lineLimit(1)
        }
        Spacer(minLength: 0)
        Image(systemName: "chevron.right")
          .font(.system(size: 11, weight: .bold))
          .foregroundColor(palette.text2)
      }
      .padding(.horizontal, 10)
      .frame(width: width)
      .frame(maxWidth: width == nil ? .infinity : nil, minHeight: 56, maxHeight: 56)
      .contentShape(Rectangle())
    }
    .buttonStyle(CardPress(palette: palette))
    .accessibilityLabel("\(row.title). \(detail)")
  }

  /// "Contact · (512) 555-0134".
  private var detail: String {
    guard let line = row.line, !line.isEmpty else { return row.what }
    return "\(row.what) · \(line)"
  }

  /// Core names the picture (`KeyboardSearchRow.icon`); a name this keyboard doesn't know gets the plain one.
  private var icon: String {
    switch row.icon {
    case "person": return "person"
    case "building": return "building.2"
    case "lead": return "flag"
    case "money": return "dollarsign.circle"
    case "message": return "bubble.left"
    case "calendar": return "calendar"
    case "task": return "checkmark.circle"
    case "note": return "note.text"
    case "file": return "doc"
    case "form": return "list.clipboard"
    case "book": return "book"
    default: return "square.stack"
    }
  }
}

/// A result's details: tap one to type it. They stay up after a tap, so a phone number can follow a name.
private struct DetailPanel: View {
  @ObservedObject var model: KeyboardModel
  let row: KbSearchRow
  let palette: Palette

  var body: some View {
    let words = model.words
    VStack(spacing: 0) {
      ScrollView {
        LazyVGrid(columns: Grid.columns(landscape: model.landscape), spacing: 6) {
          ForEach(row.details) { detail in
            let getting = model.fetching == detail.id
            Button(action: { model.use(detail) }) {
              VStack(alignment: .leading, spacing: 1) {
                Text(detail.label)
                  .font(.system(size: 12, weight: .semibold))
                  .foregroundColor(palette.accentText)
                  .lineLimit(1)
                Text(getting ? (words?.gettingLink ?? OwnWords.gettingLink) : detail.shown)
                  .font(.system(size: 14))
                  .foregroundColor(palette.text)
                  .lineLimit(2)
                  .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
              }
              .padding(.horizontal, 11)
              .padding(.vertical, 8)
              .frame(maxWidth: .infinity, minHeight: 62, maxHeight: 62, alignment: .topLeading)
              .contentShape(Rectangle())
            }
            .buttonStyle(CardPress(palette: palette))
            .accessibilityLabel("\(detail.label). \(detail.shown)")
          }
        }
        .padding(8)
      }
      .frame(maxHeight: .infinity)
      // Along the bottom, as under the templates and links: the next keyboard, what to do here, and delete.
      HStack(spacing: 0) {
        if model.showsGlobe {
          GlobeKey(palette: palette, model: model, plain: true)
            .frame(width: 44)
        }
        Text(words?.pickDetail ?? OwnWords.pickDetail)
          .font(.system(size: 13, weight: .medium))
          .foregroundColor(palette.text2)
          .lineLimit(1)
          .frame(maxWidth: .infinity)
        DeleteTab(model: model, palette: palette)
          .frame(width: 56)
      }
      .padding(.horizontal, 4)
      .frame(height: KeyboardView.tabHeight(landscape: model.landscape))
      .overlay(Rectangle().fill(palette.divider).frame(height: 0.5), alignment: .top)
    }
  }
}

// MARK: - Search

private struct SearchPanel: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  let height: CGFloat

  var body: some View {
    let strip: CGFloat = model.landscape ? 58 : 72
    VStack(spacing: 0) {
      Group {
        let hits = model.hits
        let words = model.words
        if model.query.trimmingCharacters(in: .whitespaces).isEmpty {
          Hint(
            text: model.online != nil
              ? (words?.searchAllHint ?? OwnWords.searchAllHint) : (words?.searchHint ?? OwnWords.searchHint),
            palette: palette)
        } else if hits.isEmpty {
          // Still asking HandsFreeOS, then why it found nothing (its own words), else nothing on this phone matches.
          Hint(
            text: model.searching
              ? (words?.searching ?? OwnWords.searching)
              : (model.searchNote ?? words?.noMatches ?? OwnWords.noMatches),
            palette: palette)
        } else {
          ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 6) {
              ForEach(hits) { hit in
                switch hit {
                case .template(let template):
                  TemplateCard(template: template, model: model, palette: palette, width: 200) { model.use(template) }
                case .link(let link):
                  LinkCard(link: link, palette: palette, width: 200) { model.use(link) }
                case .row(let row):
                  RowCard(row: row, palette: palette, width: 220) { model.open(row) }
                }
              }
              // After the cards from this phone: HandsFreeOS is still looking, or why it found nothing more.
              if model.searching {
                ProgressView()
                  .tint(palette.text2)
                  .frame(width: 44)
                  .accessibilityLabel(words?.searching ?? OwnWords.searching)
              } else if let note = model.searchNote, model.found.isEmpty, model.online != nil {
                Text(note)
                  .font(.system(size: 12.5))
                  .foregroundColor(palette.text2)
                  .lineLimit(3)
                  .multilineTextAlignment(.leading)
                  .frame(width: 200, alignment: .leading)
              }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
          }
        }
      }
      .frame(height: strip)
      Keys(model: model, palette: palette, rowHeight: (height - strip - 8) / 4)
    }
  }
}

private struct Hint: View {
  let text: String
  let palette: Palette

  var body: some View {
    Text(text)
      .font(.system(size: 14))
      .foregroundColor(palette.text2)
      .lineLimit(2)
      .multilineTextAlignment(.center)
      .padding(.horizontal, 16)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

// MARK: - Ask HandsFreeOS

/// The bar while asking: the Ask box, typed with the letters below; then the question while its answer is on the
/// way; then a box to ask a follow-up.
private struct AskBar: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let words = model.words
    switch model.askStage {
    case .typing:
      HStack(spacing: 8) {
        Image(systemName: "sparkles")
          .font(.system(size: 16, weight: .medium))
          .foregroundColor(Color(hex: 0x2D69D8))
        if model.question.isEmpty {
          Caret()
          Text(words?.ask ?? OwnWords.ask)
            .font(.system(size: 16))
            .foregroundColor(Color(hex: 0x8A909A))
            .lineLimit(1)
        } else {
          Text(model.question)
            .font(.system(size: 16))
            .foregroundColor(Color(hex: 0x191D25))
            .lineLimit(1)
            .truncationMode(.head)
          Caret()
        }
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 11)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(RoundedRectangle(cornerRadius: 11).fill(Color.white))
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(model.question.isEmpty ? (words?.ask ?? OwnWords.ask) : model.question)
      BarButton(label: words?.cancel ?? OwnWords.cancel, filled: false) { model.cancelAsk() }
    case .thinking:
      Text(model.asked)
        .font(.system(size: 15, weight: .medium))
        .foregroundColor(.white)
        .lineLimit(1)
        .padding(.horizontal, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
      BarButton(label: words?.askStop ?? OwnWords.askStop, filled: true) { model.stopAsk() }
    case .answer:
      Button(action: { model.followUp() }) {
        HStack(spacing: 8) {
          Image(systemName: "sparkles")
            .font(.system(size: 16, weight: .medium))
          Text(words?.askFollowUp ?? OwnWords.askFollowUp)
            .font(.system(size: 16))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
          Spacer(minLength: 0)
        }
        .foregroundColor(Color.white.opacity(0.85))
        .padding(.horizontal, 11)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 11).fill(palette.field))
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(words?.askFollowUp ?? OwnWords.askFollowUp)
      BarButton(label: words?.done ?? OwnWords.done, filled: false) { model.leaveAsk() }
    }
  }
}

/// Below the bar while asking: the letters under a strip of rewrites, then the answer.
private struct AskPanel: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  let height: CGFloat

  var body: some View {
    let strip: CGFloat = model.landscape ? 58 : 72
    if model.askStage == .typing {
      VStack(spacing: 0) {
        AskStrip(model: model, palette: palette)
          .frame(height: strip)
        Keys(model: model, palette: palette, rowHeight: (height - strip - 8) / 4)
      }
    } else {
      AskAnswer(model: model, palette: palette)
    }
  }
}

/// Over the letters while a question is typed: why the last one got no answer (a tap puts it away), or what to do
/// here and the one-tap rewrites.
private struct AskStrip: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    if let note = model.askNote {
      Button(action: { model.dismissAskNote() }) {
        Text(note)
          .font(.system(size: 13, weight: .medium))
          .foregroundColor(palette.warning)
          .lineLimit(4)
          .minimumScaleFactor(0.8)
          .multilineTextAlignment(.leading)
          .padding(.horizontal, 18)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
          .background(
            RoundedRectangle(cornerRadius: 10)
              .fill(palette.warningSoft)
              .padding(.horizontal, 8)
              .padding(.vertical, 3)
          )
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
    } else {
      VStack(spacing: 0) {
        Text(model.words?.askHint ?? OwnWords.askHint)
          .font(.system(size: 13))
          .foregroundColor(palette.text2)
          .lineLimit(1)
          .minimumScaleFactor(0.75)
          .padding(.horizontal, 12)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        RewriteChips(model: model, palette: palette, withCopied: true)
          .frame(height: model.landscape ? 34 : 40)
      }
    }
  }
}

/// The one-tap rewrites, as chips: of the answer showing, else of the words in the Ask box, else of what was copied.
/// Translate swaps them for the languages.
private struct RewriteChips: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  /// Over the letters, the first chip is Use what I copied, while there are words copied.
  let withCopied: Bool

  var body: some View {
    let words = model.words
    let useCopied = words?.askUseCopied ?? OwnWords.askUseCopied
    let usingCopied = words?.askUsingCopied ?? OwnWords.askUsingCopied
    if model.rewriting {
      HStack(spacing: 8) {
        ProgressView()
          .tint(palette.text2)
        Text(words?.rewriting ?? OwnWords.rewriting)
          .font(.system(size: 13.5, weight: .medium))
          .foregroundColor(palette.text2)
          .lineLimit(1)
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 12)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 6) {
          if model.pickingLanguage {
            FolderChip(label: words?.back ?? OwnWords.back, on: false, palette: palette) { model.closeLanguages() }
            ForEach(model.languages) { language in
              FolderChip(label: language.shown, on: false, palette: palette) { model.tapLanguage(language.id) }
            }
          } else {
            if withCopied, model.canPaste || model.usingCopied {
              FolderChip(label: model.usingCopied ? usingCopied : useCopied, on: model.usingCopied, palette: palette) {
                model.toggleCopied()
              }
            }
            ForEach(model.rewrites) { rewrite in
              FolderChip(label: rewrite.shown, on: false, palette: palette) { model.tapRewrite(rewrite.id) }
            }
          }
        }
        .padding(.horizontal, 8)
      }
    }
  }
}

/// An answer on its way, then the answer: its words, its cards, the rewrites, and Try again and Insert along the
/// bottom.
private struct AskAnswer: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let words = model.words
    let thinking = model.askStage == .thinking
    let step = model.askStep ?? words?.askThinking
    VStack(spacing: 0) {
      if thinking {
        VStack(spacing: 10) {
          ProgressView()
            .tint(palette.text2)
          Text(step ?? OwnWords.askThinking)
            .font(.system(size: 14))
            .foregroundColor(palette.text2)
            .lineLimit(2)
            .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        ScrollView {
          VStack(alignment: .leading, spacing: 8) {
            if !model.askText.isEmpty {
              Text(model.askText)
                .font(.system(size: 15))
                .foregroundColor(palette.text)
                .multilineTextAlignment(.leading)
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 12).fill(palette.key))
            }
            ForEach(model.askCards) { card in
              AskCardView(model: model, card: card, palette: palette)
            }
          }
          .padding(8)
        }
        .frame(maxHeight: .infinity)
        if !model.askText.isEmpty {
          RewriteChips(model: model, palette: palette, withCopied: false)
            .frame(height: model.landscape ? 32 : 38)
        }
      }
      // Along the bottom, as under the templates and links: the next keyboard, Try again, Insert, and delete.
      HStack(spacing: 6) {
        if model.showsGlobe {
          GlobeKey(palette: palette, model: model, plain: true)
            .frame(width: 44)
        }
        if thinking {
          Spacer(minLength: 0)
        } else {
          AskButton(
            label: words?.askAgain ?? OwnWords.askAgain, systemImage: "arrow.clockwise", filled: false,
            palette: palette
          ) { model.tryAgain() }
          AskButton(
            label: words?.askInsert ?? OwnWords.askInsert, systemImage: "text.insert", filled: true,
            palette: palette
          ) { model.insertAnswer() }
          .disabled(model.askText.isEmpty)
          .opacity(model.askText.isEmpty ? 0.45 : 1)
        }
        DeleteTab(model: model, palette: palette)
          .frame(width: 56)
      }
      .padding(.horizontal, 4)
      .frame(height: KeyboardView.tabHeight(landscape: model.landscape))
      .overlay(Rectangle().fill(palette.divider).frame(height: 0.5), alignment: .top)
    }
  }
}

/// A button under an answer or on a card: filled for the one that goes ahead (Insert, Confirm).
private struct AskButton: View {
  let label: String
  var systemImage: String? = nil
  let filled: Bool
  let palette: Palette
  /// The face of one that isn't filled, where the key colour wouldn't show (on a card).
  var plain: Color? = nil
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 5) {
        if let systemImage {
          Image(systemName: systemImage)
            .font(.system(size: 13, weight: .semibold))
        }
        Text(label)
          .font(.system(size: 14.5, weight: .semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .foregroundColor(filled ? palette.onAccent : palette.text)
      .padding(.horizontal, 10)
      .frame(maxWidth: .infinity)
      .frame(height: 34)
      .background(RoundedRectangle(cornerRadius: 9).fill(filled ? palette.accent : (plain ?? palette.key)))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
  }
}

/// A card under an answer: a title and a few lines, each a tap to type. One that waits for the person's OK has Cancel
/// and Confirm, as in the app, then says how it went.
private struct AskCardView: View {
  @ObservedObject var model: KeyboardModel
  let card: KeyboardModel.AskCard
  let palette: Palette

  var body: some View {
    let words = model.words
    let shown = card.card
    let waits = shown.kind == "confirm"
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        if shown.kind == "done" {
          Image(systemName: "checkmark.circle.fill")
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(palette.accentText)
        }
        Text(shown.title)
          .font(.system(size: 14.5, weight: .semibold))
          .foregroundColor(palette.text)
          .multilineTextAlignment(.leading)
      }
      ForEach(Array(shown.lines.enumerated()), id: \.offset) { item in
        if waits {
          Text(item.element)
            .font(.system(size: 13.5))
            .foregroundColor(palette.text2)
            .multilineTextAlignment(.leading)
        } else {
          Button(action: { model.insertLine(item.element) }) {
            Text(item.element)
              .font(.system(size: 13.5))
              .foregroundColor(palette.text)
              .multilineTextAlignment(.leading)
              // Room for a finger.
              .padding(.vertical, 3)
              .frame(maxWidth: .infinity, alignment: .leading)
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
        }
      }
      if let message = shown.body, !message.isEmpty {
        Text(message)
          .font(.system(size: 13.5))
          .foregroundColor(palette.text)
          .multilineTextAlignment(.leading)
          .padding(8)
          .frame(maxWidth: .infinity, alignment: .leading)
          .background(RoundedRectangle(cornerRadius: 8).fill(palette.tray))
      }
      ForEach(Array(shown.warnings.enumerated()), id: \.offset) { item in
        Text(item.element)
          .font(.system(size: 12.5, weight: .medium))
          .foregroundColor(palette.warning)
          .multilineTextAlignment(.leading)
          .padding(.horizontal, 8)
          .padding(.vertical, 5)
          .frame(maxWidth: .infinity, alignment: .leading)
          .background(RoundedRectangle(cornerRadius: 8).fill(palette.warningSoft))
      }
      if let note = shown.note, !note.isEmpty {
        Text(note)
          .font(.system(size: 12.5))
          .foregroundColor(palette.text2)
          .multilineTextAlignment(.leading)
      }
      if let outcome = card.outcome {
        // How it went. A tap types it: a link or a code shown only once is here to pass on.
        Button(action: { model.insertLine(outcome) }) {
          Text(outcome)
            .font(.system(size: 13.5, weight: .semibold))
            .foregroundColor(palette.accentText)
            .multilineTextAlignment(.leading)
            .padding(.vertical, 3)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
      } else if card.working {
        HStack(spacing: 8) {
          ProgressView()
            .tint(palette.text2)
          Text(words?.askWorking ?? OwnWords.askWorking)
            .font(.system(size: 13.5))
            .foregroundColor(palette.text2)
        }
      } else if waits, shown.callId != nil, let confirm = shown.confirm {
        HStack(spacing: 8) {
          AskButton(label: words?.cancel ?? OwnWords.cancel, filled: false, palette: palette, plain: palette.tray) {
            model.decide(card.id, confirm: false)
          }
          AskButton(label: confirm, filled: true, palette: palette) { model.decide(card.id, confirm: true) }
        }
        .padding(.top, 2)
      }
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 10)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(
      RoundedRectangle(cornerRadius: 12)
        .fill(palette.key)
        .shadow(color: palette.shadow, radius: 0, x: 0, y: 1)
    )
  }
}

// MARK: - Emoji

/// The bar over the emoji: a box to find one by name, and the way back to the letters. While searching, the words
/// typed with the letters below.
private struct EmojiBar: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let words = model.words
    let label = words?.emojiSearch ?? OwnWords.emojiSearch
    if model.emojiSearching {
      HStack(spacing: 8) {
        Image(systemName: "magnifyingglass")
          .font(.system(size: 16, weight: .medium))
          .foregroundColor(Color(hex: 0x8A909A))
        if model.emojiQuery.isEmpty {
          Caret()
          Text(label)
            .font(.system(size: 16))
            .foregroundColor(Color(hex: 0x8A909A))
            .lineLimit(1)
        } else {
          Text(model.emojiQuery)
            .font(.system(size: 16))
            .foregroundColor(Color(hex: 0x191D25))
            .lineLimit(1)
            .truncationMode(.head)
          Caret()
        }
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 11)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(RoundedRectangle(cornerRadius: 11).fill(Color.white))
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(model.emojiQuery.isEmpty ? label : model.emojiQuery)
      BarButton(label: words?.cancel ?? OwnWords.cancel, filled: false) { model.endEmojiSearch() }
    } else {
      Button(action: { model.startEmojiSearch() }) {
        HStack(spacing: 8) {
          Image(systemName: "magnifyingglass")
            .font(.system(size: 16, weight: .medium))
          Text(label)
            .font(.system(size: 16))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
          Spacer(minLength: 0)
        }
        .foregroundColor(Color.white.opacity(0.85))
        .padding(.horizontal, 11)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 11).fill(palette.field))
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(label)
      Button(action: { model.leaveEmoji() }) {
        Image(systemName: "keyboard")
          .font(.system(size: 22, weight: .regular))
          .foregroundColor(.white)
          .frame(width: 46)
          .frame(maxHeight: .infinity)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(words?.toLetters ?? OwnWords.toLetters)
    }
  }
}

/// Below the bar: the emoji of one group over the buttons for the groups, or, while searching, what was found over
/// the letters.
private struct EmojiPanel: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  let height: CGFloat

  var body: some View {
    if model.emojiSearching {
      let strip: CGFloat = model.landscape ? 58 : 72
      VStack(spacing: 0) {
        EmojiStrip(model: model, palette: palette)
          .frame(height: strip)
        Keys(model: model, palette: palette, rowHeight: (height - strip - 8) / 4)
      }
    } else {
      VStack(spacing: 0) {
        EmojiGrid(model: model, palette: palette)
          .frame(maxHeight: .infinity)
        EmojiTabs(model: model, palette: palette)
          .frame(height: KeyboardView.tabHeight(landscape: model.landscape))
      }
    }
  }
}

/// One group's emoji under its name. A tap types one, and the grid stays for the next.
private struct EmojiGrid: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let columns = Array(repeating: GridItem(.flexible(), spacing: 0), count: model.landscape ? 14 : 8)
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        Text(model.emojiGroupName)
          .font(.system(size: 11.5, weight: .semibold))
          .foregroundColor(palette.text2)
          .lineLimit(1)
          .padding(.horizontal, 10)
          .padding(.top, 6)
          .padding(.bottom, 2)
          .accessibilityAddTraits(.isHeader)
        LazyVGrid(columns: columns, spacing: 0) {
          ForEach(model.shownEmoji, id: \.self) { emoji in
            EmojiKey(emoji: emoji, size: model.landscape ? 26 : 29, palette: palette) { model.use(emoji: emoji) }
              .frame(height: model.landscape ? 36 : 42)
          }
        }
        .padding(.horizontal, 4)
        .padding(.bottom, 4)
      }
    }
    // Each group starts at its top.
    .id(model.emojiGroup)
  }
}

/// What the search found, in a row over the letters.
private struct EmojiStrip: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let found = model.emojiFound
    if found.isEmpty {
      Hint(text: model.words?.emojiNone ?? OwnWords.emojiNone, palette: palette)
    } else {
      ScrollView(.horizontal, showsIndicators: false) {
        LazyHStack(spacing: 0) {
          ForEach(found, id: \.self) { emoji in
            EmojiKey(emoji: emoji, size: 30, palette: palette) { model.use(emoji: emoji) }
              .frame(width: 46)
          }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 4)
      }
      // Each new word starts at the first one found.
      .id(model.emojiQuery)
    }
  }
}

/// Along the bottom of the emoji: the next keyboard, ABC back to the letters, the groups, and delete.
private struct EmojiTabs: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    let words = model.words
    HStack(spacing: 0) {
      if model.showsGlobe {
        GlobeKey(palette: palette, model: model, plain: true)
          .frame(width: 44)
      }
      Button(action: { model.leaveEmoji() }) {
        Text(words?.letters ?? OwnWords.letters)
          .font(.system(size: 15, weight: .semibold))
          .foregroundColor(palette.text)
          .lineLimit(1)
          .frame(width: 48)
          .frame(maxHeight: .infinity)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(words?.toLetters ?? OwnWords.toLetters)
      GeometryReader { geometry in
        let tabs = model.emojiTabs
        // Every group shows on a wide phone; a narrow one slides them.
        let width = max(32, geometry.size.width / CGFloat(max(tabs.count, 1)))
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 0) {
            ForEach(tabs) { tab in
              let on = tab.id == model.emojiGroup
              Button(action: { model.pickEmojiGroup(tab.id) }) {
                Group {
                  if tab.id == KeyboardModel.recentEmojiGroup {
                    Image(systemName: "clock")
                      .font(.system(size: 17, weight: .medium))
                      .foregroundColor(on ? palette.accentText : palette.text2)
                  } else {
                    Text(tab.icon)
                      .font(.system(size: 19))
                  }
                }
                .frame(width: width - 4, height: 32)
                .background(RoundedRectangle(cornerRadius: 9).fill(on ? palette.accentSoft : Color.clear))
                .frame(width: width, height: geometry.size.height)
                .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              .accessibilityLabel(tab.name)
              .accessibilityAddTraits(on ? .isSelected : [])
            }
          }
        }
      }
      DeleteTab(model: model, palette: palette)
        .frame(width: 56)
    }
    .padding(.horizontal, 4)
    .overlay(Rectangle().fill(palette.divider).frame(height: 0.5), alignment: .top)
  }
}

/// An emoji to tap: a little darker while pressed, so the tap is felt.
private struct EmojiPress: ButtonStyle {
  let palette: Palette

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .background(RoundedRectangle(cornerRadius: 8).fill(configuration.isPressed ? palette.keyDown : Color.clear))
  }
}

private struct EmojiKey: View {
  let emoji: String
  let size: CGFloat
  let palette: Palette
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Text(emoji)
        .font(.system(size: size))
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
    }
    .buttonStyle(EmojiPress(palette: palette))
  }
}

// MARK: - The keys

private struct Keys: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette
  let rowHeight: CGFloat

  private var rows: [[String]] {
    switch model.layer {
    case .letters: return letterRows
    case .numbers: return numberRows
    case .symbols: return symbolRows
    }
  }

  var body: some View {
    GeometryReader { geometry in
      let unit = (geometry.size.width - 6) / 10
      VStack(spacing: 0) {
        // Row 1: ten keys.
        HStack(spacing: 0) {
          ForEach(rows[0], id: \.self) { character($0, width: unit) }
        }
        // Row 2: nine letters inset by half a key, or ten numbers and symbols.
        HStack(spacing: 0) {
          ForEach(rows[1], id: \.self) { character($0, width: unit) }
        }
        // Row 3: shift (or the other symbols), the rest, delete.
        HStack(spacing: 0) {
          switch model.layer {
          case .letters:
            KeyCap(
              systemImage: model.shift == .lock ? "capslock.fill" : (model.shift == .once ? "shift.fill" : "shift"),
              label: "Shift", special: true, palette: palette, tint: model.shift == .off ? nil : palette.accent
            ) { model.tapShift() }
            .onTouchDown { model.keyDown(.modifier) }
            .frame(width: unit * 1.5)
          case .numbers:
            KeyCap(text: "#+=", special: true, palette: palette) { model.switchLayer(.symbols) }
              .onTouchDown { model.keyDown(.modifier) }
              .frame(width: unit * 1.5)
          case .symbols:
            KeyCap(text: "123", special: true, palette: palette) { model.switchLayer(.numbers) }
              .onTouchDown { model.keyDown(.modifier) }
              .frame(width: unit * 1.5)
          }
          Spacer(minLength: 0)
          ForEach(rows[2], id: \.self) { character($0, width: model.layer == .letters ? unit : unit * 1.4) }
          Spacer(minLength: 0)
          KeyCap(
            systemImage: "delete.left", label: "Delete", special: true, palette: palette,
            onDown: { model.startDelete() }
          ) { model.stopDelete() }
          .onTouchDown { model.keyDown(.delete) }
          .frame(width: unit * 1.5)
        }
        // Row 4: letters or numbers, the next keyboard, the emoji, space, return.
        HStack(spacing: 0) {
          if model.layer == .letters {
            KeyCap(text: "123", special: true, palette: palette) { model.switchLayer(.numbers) }
              .onTouchDown { model.keyDown(.modifier) }
              .frame(width: unit * 1.5)
          } else {
            KeyCap(text: model.words?.letters ?? OwnWords.letters, special: true, palette: palette) {
              model.switchLayer(.letters)
            }
            .onTouchDown { model.keyDown(.modifier) }
            .frame(width: unit * 1.5)
          }
          if model.showsGlobe {
            GlobeKey(palette: palette, model: model, plain: false)
              .frame(width: unit * 1.2)
          }
          // The emoji, while the letters type into the app (a first name, a search and a question take none).
          if model.mode == .keys, model.asking == nil, model.hasEmoji {
            KeyCap(
              systemImage: "face.smiling", label: model.words?.emoji ?? OwnWords.emoji, special: true,
              palette: palette
            ) { model.startEmoji() }
            .onTouchDown { model.keyDown(.modifier) }
            .frame(width: unit * 1.2)
          }
          SpaceKey(model: model, palette: palette)
          KeyCap(
            text: model.enterLabel, special: true, palette: palette, small: true,
            tint: model.asking != nil || model.mode == .ask ? palette.accent : nil
          ) { model.enter() }
          .onTouchDown { model.keyDown(.modifier) }
          .frame(width: unit * 2.3)
        }
      }
      .padding(.horizontal, 3)
      .padding(.vertical, 4)
      .frame(width: geometry.size.width, height: geometry.size.height)
    }
  }

  private func character(_ c: String, width: CGFloat) -> some View {
    let shown = model.layer == .letters && model.shift != .off ? c.uppercased() : c
    return KeyCap(text: shown, special: false, palette: palette) { model.type(c) }
      .onTouchDown { model.keyDown(.input) }
      .frame(width: width, height: rowHeight)
  }
}

/// A key: its face inset in a cell that takes the touches around it too. Types when the finger lifts; `onDown`
/// is for delete, which starts on the touch and repeats while held. A `tint` on a text key fills its face (the Add key).
/// `onTouchDown` is the buzz and the click, which come as the finger lands, as on the phone's own keyboard.
private struct KeyCap: View {
  var text: String? = nil
  var systemImage: String? = nil
  var label: String? = nil
  let special: Bool
  let palette: Palette
  var tint: Color? = nil
  var small = false
  var onDown: (() -> Void)? = nil
  var touchDown: (() -> Void)? = nil
  let onUp: () -> Void

  @State private var down = false

  func onTouchDown(_ action: @escaping () -> Void) -> KeyCap {
    var copy = self
    copy.touchDown = action
    return copy
  }

  init(
    text: String, special: Bool, palette: Palette, small: Bool = false, tint: Color? = nil,
    onUp: @escaping () -> Void
  ) {
    self.text = text
    self.special = special
    self.palette = palette
    self.small = small
    self.tint = tint
    self.onUp = onUp
  }

  init(
    systemImage: String, label: String, special: Bool, palette: Palette, tint: Color? = nil,
    onDown: (() -> Void)? = nil, onUp: @escaping () -> Void
  ) {
    self.systemImage = systemImage
    self.label = label
    self.special = special
    self.palette = palette
    self.tint = tint
    self.onDown = onDown
    self.onUp = onUp
  }

  private var face: Color {
    if text != nil, let tint { return down ? tint.opacity(0.8) : tint }
    return down ? (special ? palette.specialDown : palette.keyDown) : (special ? palette.special : palette.key)
  }

  var body: some View {
    ZStack {
      RoundedRectangle(cornerRadius: 6)
        .fill(face)
        .shadow(color: palette.shadow, radius: 0, x: 0, y: 1)
        .padding(.horizontal, 3)
        .padding(.vertical, 5)
      if let systemImage {
        Image(systemName: systemImage)
          .font(.system(size: 18, weight: .medium))
          .foregroundColor(tint ?? palette.text)
      } else if let text {
        Text(text)
          .font(.system(size: small || text.count > 2 ? 15 : 22))
          .foregroundColor(tint != nil ? palette.onAccent : (small && !special ? palette.text2 : palette.text))
          .lineLimit(1)
          .minimumScaleFactor(0.6)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .contentShape(Rectangle())
    .gesture(
      DragGesture(minimumDistance: 0)
        .onChanged { _ in
          guard !down else { return }
          down = true
          touchDown?()
          onDown?()
        }
        .onEnded { _ in
          down = false
          onUp()
        }
    )
    .accessibilityElement()
    .accessibilityLabel(label ?? text ?? "")
    .accessibilityAddTraits(.isButton)
    .accessibilityAction {
      onDown?()
      onUp()
    }
  }
}

/// Space. A tap types one; a slide along it moves the cursor, a character for every few points, as Gboard's does.
/// Sliding types no space. A first name, a search or a question has no cursor to move, so there it only types.
private struct SpaceKey: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  @State private var down = false
  @State private var sliding = false
  /// How many characters this slide has moved the cursor so far, left when negative.
  @State private var moved = 0

  /// How far before it's a slide and not a tap, and how far for each character.
  private static let slideStart: CGFloat = 16
  private static let slideStep: CGFloat = 9

  var body: some View {
    ZStack {
      RoundedRectangle(cornerRadius: 6)
        .fill(down ? palette.keyDown : palette.key)
        .shadow(color: palette.shadow, radius: 0, x: 0, y: 1)
        .padding(.horizontal, 3)
        .padding(.vertical, 5)
      Text(OwnWords.space)
        .font(.system(size: 15))
        .foregroundColor(palette.text2)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .contentShape(Rectangle())
    .gesture(
      DragGesture(minimumDistance: 0)
        .onChanged { value in
          let first = !down
          if first {
            down = true
            sliding = false
            moved = 0
            model.keyDown(.input)
          }
          guard !model.typesInBar else { return }
          let across = value.translation.width
          let slides = (!first && sliding) || abs(across) >= Self.slideStart
          guard slides else { return }
          sliding = true
          let before = first ? 0 : moved
          let wanted = Int(across / Self.slideStep)
          if wanted != before {
            model.moveCursor(by: wanted - before)
            moved = wanted
          }
        }
        .onEnded { _ in
          // After a slide the cursor is somewhere new: a capital may be wanted there.
          if sliding { model.fieldChanged() } else { model.type(" ") }
          down = false
          sliding = false
          moved = 0
        }
    )
    .accessibilityElement()
    .accessibilityLabel("space")
    .accessibilityAddTraits(.isButton)
    .accessibilityAction { model.type(" ") }
  }
}

/// The next-keyboard key. iOS's own handler gives it the system's behaviour: a tap moves to the next keyboard, a
/// press and hold lists them all. `plain` draws it bare, among the buttons under the templates and links.
private struct GlobeKey: UIViewRepresentable {
  let palette: Palette
  @ObservedObject var model: KeyboardModel
  let plain: Bool

  func makeUIView(context: Context) -> UIButton {
    let button = UIButton(type: .system)
    button.setImage(UIImage(systemName: "globe"), for: .normal)
    button.layer.cornerRadius = 6
    button.accessibilityLabel = "Next keyboard"
    if let controller = context.coordinator.controller {
      button.addTarget(
        controller, action: #selector(UIInputViewController.handleInputModeList(from:with:)), for: .allTouchEvents)
    }
    return button
  }

  func updateUIView(_ button: UIButton, context: Context) {
    button.tintColor = UIColor(plain ? palette.text2 : palette.text)
    button.backgroundColor = plain ? .clear : UIColor(palette.special)
  }

  func makeCoordinator() -> Coordinator { Coordinator(model: model) }

  @MainActor
  final class Coordinator {
    weak var controller: UIInputViewController?
    init(model: KeyboardModel) { controller = model.inputController }
  }
}

// MARK: - Messages and the businesses

private struct Message: View {
  let text: String
  let palette: Palette

  var body: some View {
    Text(text)
      .font(.system(size: 15))
      .foregroundColor(palette.text2)
      .multilineTextAlignment(.center)
      .padding(.horizontal, 24)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

private struct BusinessList: View {
  @ObservedObject var model: KeyboardModel
  let palette: Palette

  var body: some View {
    ScrollView {
      LazyVStack(spacing: 6) {
        ForEach(model.data?.businesses ?? []) { business in
          Button(action: { model.pick(business) }) {
            HStack {
              Text(business.name)
                .font(.system(size: 15, weight: .semibold))
                .foregroundColor(palette.text)
                .lineLimit(1)
              Spacer(minLength: 0)
              if business.id == model.business?.id {
                Image(systemName: "checkmark")
                  .font(.system(size: 14, weight: .bold))
                  .foregroundColor(palette.accentText)
              }
            }
            .padding(.horizontal, 14)
            .frame(height: 46)
            .contentShape(Rectangle())
          }
          .buttonStyle(CardPress(palette: palette))
          .accessibilityLabel(business.name)
          .accessibilityAddTraits(business.id == model.business?.id ? .isSelected : [])
        }
      }
      .padding(8)
    }
  }
}

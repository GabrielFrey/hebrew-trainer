import UIKit
internal import Expo

/// Same key as `THEME_DEFAULTS_KEY` in apps/mobile/lib/prefs-core.ts. JS writes it via Settings.
private let bitiThemeDefaultsKey = "biti_theme"

/// Sand from the design tokens. Only used for the window behind the splash, before JS runs.
private let bitiDarkSand = UIColor(red: 16.0 / 255.0, green: 24.0 / 255.0, blue: 32.0 / 255.0, alpha: 1)
private let bitiLightSand = UIColor(red: 245.0 / 255.0, green: 247.0 / 255.0, blue: 251.0 / 255.0, alpha: 1)

private func bitiSavedInterfaceStyle() -> UIUserInterfaceStyle {
  switch UserDefaults.standard.string(forKey: bitiThemeDefaultsKey) {
  case "dark":
    return .dark
  case "light":
    return .light
  default:
    return .unspecified
  }
}

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
  // Extension point for config plugins.

  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    let style = bitiSavedInterfaceStyle()
    // Set before the window and the splash storyboard are created, so a dark app on a light
    // phone does not build the splash in the system colour and then flash it again later.
    if style != .unspecified, let windowScene = scene as? UIWindowScene {
      if #available(iOS 17.0, *) {
        windowScene.traitOverrides.userInterfaceStyle = style
      }
    }
    super.scene(scene, willConnectTo: session, options: connectionOptions)
    guard style != .unspecified, let window = self.window else { return }
    window.overrideUserInterfaceStyle = style
    window.backgroundColor = style == .dark ? bitiDarkSand : bitiLightSand
    // JS updates the window override when the learner changes theme. A scene trait left in place
    // would keep the launch choice for the whole process.
    if #available(iOS 17.0, *), let windowScene = scene as? UIWindowScene {
      windowScene.traitOverrides.userInterfaceStyle = .unspecified
    }
  }
}

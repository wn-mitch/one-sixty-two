import UIKit

@MainActor
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        // A universal link that launched the app opens once the game view loads.
        if let path = connectionOptions.userActivities.lazy.compactMap(Self.linkPath).first {
            GameViewController.open(path: path, in: nil)
        }

        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = GameViewController()
        self.window = window
        window.makeKeyAndVisible()
    }

    /// A universal link tapped while the app is running, such as a challenge link from Messages.
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        guard let path = Self.linkPath(userActivity) else { return }
        GameViewController.open(path: path, in: window?.rootViewController as? GameViewController)
    }

    private static func linkPath(_ activity: NSUserActivity) -> String? {
        guard activity.activityType == NSUserActivityTypeBrowsingWeb, let url = activity.webpageURL else { return nil }
        return GameURLPolicy.linkPath(url)
    }
}

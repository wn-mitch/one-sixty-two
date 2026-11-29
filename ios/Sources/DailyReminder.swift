import UserNotifications

/// A local notification every day at 9:00 New York time, after the daily run turns over at midnight
/// there (`src/lib/game/daily.ts`). Tapping it opens `/daily`.
enum DailyReminder {
    static let identifier = "daily-available"
    static let path = "/daily"

    /// Repeats at 9:00 on New York's wall clock, daylight saving included, wherever the device is.
    static var trigger: UNCalendarNotificationTrigger {
        var components = DateComponents()
        components.calendar = Calendar(identifier: .gregorian)
        components.timeZone = TimeZone(identifier: "America/New_York")
        components.hour = 9
        components.minute = 0
        return UNCalendarNotificationTrigger(dateMatching: components, repeats: true)
    }

    static var request: UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = "Today’s daily is live"
        content.body = "Same packs and home park as everyone. Can you go 162-0?"
        content.sound = .default
        return UNNotificationRequest(identifier: identifier, content: content, trigger: trigger)
    }

    /// Asks for permission once, then (re)schedules the reminder; the fixed identifier replaces the earlier one.
    static func schedule(center: UNUserNotificationCenter = .current()) async {
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        try? await center.add(request)
    }
}

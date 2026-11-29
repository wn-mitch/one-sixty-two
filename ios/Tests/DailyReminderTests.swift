import XCTest
@testable import OneSixtyTwo

final class DailyReminderTests: XCTestCase {
    func testFiresDailyAtNineInNewYorkWhateverTheDeviceZone() throws {
        let trigger = DailyReminder.trigger
        XCTAssertTrue(trigger.repeats)
        let next = try XCTUnwrap(trigger.nextTriggerDate())
        var newYork = Calendar(identifier: .gregorian)
        newYork.timeZone = try XCTUnwrap(TimeZone(identifier: "America/New_York"))
        let wallClock = newYork.dateComponents([.hour, .minute, .second], from: next)
        XCTAssertEqual([wallClock.hour, wallClock.minute, wallClock.second], [9, 0, 0])
        XCTAssertLessThanOrEqual(next.timeIntervalSinceNow, 24 * 60 * 60)
    }
}

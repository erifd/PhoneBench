import SwiftUI

@main
struct HelloApp: App {
    init() { print("Hello from the test app") }
    var body: some Scene {
        WindowGroup { Text("Hello from Phonebench").font(.title).padding() }
    }
}

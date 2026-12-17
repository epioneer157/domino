import Foundation

@MainActor
final class MemoryCloud: SaveCloud {
  var values: [String: Data] = [:]
  func synchronize() {}
  func data(forKey key: String) -> Data? { values[key] }
  func keys() -> [String] { Array(values.keys) }
  func set(_ data: Data, forKey key: String) { values[key] = data }
  func remove(_ key: String) { values.removeValue(forKey: key) }
}

@main
struct HintLedgerRegression {
  @MainActor
  static func main() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    let cloud = MemoryCloud(), key = "dominoWords.save.v1"
    let folders = (0..<8).map { root.appendingPathComponent(String($0)) }
    let old = try HintLedger(folder: folders[0], cloud: cloud)
    old.receiveCloud(initialSyncComplete: true)
    try old.save(game: "original board", bootstrap: true)
    for (index, id) in HintLedger.productIDs.enumerated() {
      try old.credit(id: "old-\(index)", productID: id, quantity: 1)
      try old.credit(id: "old-\(index)", productID: id, quantity: 1)
    }
    try old.spend(1, game: "exact board & undo history")
    precondition(old.record.paid == 60 && old.record.free == 4)
    precondition(old.record.packs == [1,1,1] && old.record.delivered.count == 3)
    let original = cloud.values[key]!
    let relaunched = try HintLedger(folder: folders[0], cloud: cloud)
    precondition(relaunched.record.game == "exact board & undo history")
    precondition(relaunched.record.paid == 60 && relaunched.record.free == 4)

    // Simulate iCloud returning late, after another board, purchase and hint.
    let delayed = MemoryCloud()
    let fresh = try HintLedger(folder: folders[1], cloud: delayed)
    try fresh.save(game: "random startup", bootstrap: true)
    try fresh.save(game: "local provisional board", bootstrap: false)
    try fresh.credit(id: "new-5", productID: HintLedger.productIDs[0], quantity: 1)
    try fresh.credit(id: "new-5", productID: HintLedger.productIDs[0], quantity: 1)
    try fresh.spend(1, game: "local provisional board")
    precondition(delayed.values[key] == nil, "Fresh install must never write the canonical save prematurely")
    precondition(delayed.values.keys.contains { $0.hasPrefix(key + ".pending.") })
    let previousGeneration = fresh.generation
    delayed.values[key] = original
    fresh.receiveCloud()
    precondition(fresh.record.game == "exact board & undo history")
    precondition(fresh.record.paid == 65 && fresh.record.free == 3)
    precondition(fresh.record.delivered.count == 4 && fresh.record.packs == [2,1,1])
    precondition(fresh.generation > previousGeneration)
    do { try fresh.validateGeneration(previousGeneration); fatalError("stale save was accepted") }
    catch StoreError.staleSave {}
    fresh.receiveCloud()
    precondition(fresh.record.paid == 65 && fresh.record.free == 3)
    let again = try HintLedger(folder: folders[2], cloud: delayed)
    again.syncCloud()
    precondition(again.record.game == fresh.record.game && again.record.paid == 65 && again.record.free == 3)

    // Never overwrite an old backup when the staged app is relaunched before download.
    let lag = MemoryCloud()
    let pending = try HintLedger(folder: folders[3], cloud: lag)
    try pending.save(game: "pending board", bootstrap: false)
    try pending.credit(id: "new-15", productID: HintLedger.productIDs[1], quantity: 1)
    let pendingRelaunch = try HintLedger(folder: folders[3], cloud: lag)
    pendingRelaunch.syncCloud()
    precondition(lag.values[key] == nil)
    lag.values[key] = original
    pendingRelaunch.receiveCloud(initialSyncComplete: true)
    precondition(pendingRelaunch.record.paid == 75)
    precondition(pendingRelaunch.record.game == "exact board & undo history")

    // A truly new account can keep its staged first game and later recover it.
    let empty = MemoryCloud()
    let first = try HintLedger(folder: folders[4], cloud: empty)
    try first.save(game: "first account's saved board", bootstrap: false)
    try first.credit(id: "fresh-40", productID: HintLedger.productIDs[2], quantity: 1)
    precondition(empty.values[key] == nil)
    let reinstall = try HintLedger(folder: folders[5], cloud: empty)
    reinstall.receiveCloud(initialSyncComplete: true)
    precondition(reinstall.record.game == "first account's saved board")
    precondition(reinstall.record.paid == 40 && reinstall.record.delivered.count == 1)
    precondition(empty.values[key] != nil)

    // Even recovery arriving before the first generated board retains the credit.
    let beforeBoard = try HintLedger(folder: folders[6], cloud: MemoryCloud())
    try beforeBoard.credit(id: "unfinished", productID: HintLedger.productIDs[0], quantity: 1)
    try beforeBoard.save(game: "first board", bootstrap: true)
    precondition(beforeBoard.record.game == "first board" && beforeBoard.record.paid == 5)

    // A restored transaction replay does not replenish spent hints.
    try again.credit(id: "old-0", productID: HintLedger.productIDs[0], quantity: 1)
    precondition(again.record.paid == 65)
    print("Native ledger regression: 3 packs, replay protection, local relaunch, late restore, stale write, staged relaunch, reinstall and early transaction passed.")
  }
}

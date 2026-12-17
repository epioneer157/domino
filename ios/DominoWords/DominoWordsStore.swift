import Foundation
#if !LEDGER_TEST
import React
import StoreKit
#endif

// Storage injection allows the actual ledger to be exercised with delayed cloud delivery.
@MainActor
protocol SaveCloud {
  func synchronize()
  func data(forKey key: String) -> Data?
  func keys() -> [String]
  func set(_ data: Data, forKey key: String)
  func remove(_ key: String)
}

@MainActor
final class AppleSaveCloud: SaveCloud {
  private let store = NSUbiquitousKeyValueStore.default
  func synchronize() { store.synchronize() }
  func data(forKey key: String) -> Data? { store.data(forKey: key) }
  func keys() -> [String] { Array(store.dictionaryRepresentation.keys) }
  func set(_ data: Data, forKey key: String) { store.set(data, forKey: key) }
  func remove(_ key: String) { store.removeObject(forKey: key) }
}

@MainActor
final class HintLedger {
  struct PendingCredit: Codable {
    var index: Int
    var quantity: Int
  }

  struct Record: Codable {
    var free = 5
    var paid = 0
    var packs = [0, 0, 0]
    var delivered: Set<String> = []
    var revision = 0
    var game: String?
    var updatedAt: Double?
    // A fresh installation writes to its own staging key until an actual cloud
    // snapshot or an initial-sync notification establishes the shared baseline.
    var pendingID: String?
    var pendingCredits: [String: PendingCredit]?
    var pendingSpendIDs: Set<String>?
    var appliedSpendIDs: Set<String>?
    var stagedBaselineID: String?

  }

  static let productIDs = [
    "com.epioneer.dominowords.hints.5",
    "com.epioneer.dominowords.hints.15",
    "com.epioneer.dominowords.hints.40",
  ]
  static let amounts = [5, 15, 40]

  private let url: URL
  private(set) var record: Record
  private let cloud: SaveCloud
  private let cloudKey = "dominoWords.save.v1"
  private var changedThisSession = false
  private var restoredGame: String?
  private(set) var generation = 0
  private var hasConfirmedInitialSync = false

  private var stagingPrefix: String { cloudKey + ".pending." }
  private var stagingKey: String? { record.pendingID.map { stagingPrefix + $0 } }


  init(folder: URL, cloud: SaveCloud? = nil) throws {
    self.cloud = cloud ?? AppleSaveCloud()
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    url = folder.appendingPathComponent("state.json")
    do {
      record = try JSONDecoder().decode(Record.self, from: Data(contentsOf: url))
      if record.updatedAt == nil {
        let modified = try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
        record.updatedAt = modified?.timeIntervalSince1970 ?? Date().timeIntervalSince1970
        try JSONEncoder().encode(record).write(to: url, options: .atomic)
      }
      if (record.updatedAt ?? 0) == 0, record.pendingID == nil {
        record.pendingID = UUID().uuidString
      }
    } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
      record = Record()
      record.pendingID = UUID().uuidString
    }
  }

  var balance: [String: Any] {
    var result: [String: Any] = ["free": record.free, "paid": record.paid,
      "packs": record.packs, "revision": record.revision, "generation": generation]
    result["cloudGame"] = restoredGame
    return result
  }

  // Synchronize() only starts the fetch; it does not prove the cloud is empty.
  // Never write a fresh install to the canonical key merely because time elapsed.
  func syncCloud() {
    cloud.synchronize()
    receiveCloud()
    if let stamp = record.updatedAt, stamp > 0, let data = try? JSONEncoder().encode(record) {
      if record.pendingID != nil || (hasConfirmedInitialSync && cloud.data(forKey: cloudKey) == nil) {
        publish(data)
      }
    }
  }

  private func decode(_ key: String) -> Record? {
    guard let data = cloud.data(forKey: key),
          let saved = try? JSONDecoder().decode(Record.self, from: data),
          let stamp = saved.updatedAt, stamp > 0,
          saved.free >= 0, saved.paid >= 0, saved.packs.count == 3,
          saved.packs.allSatisfy({ $0 >= 0 }), saved.game != nil else { return nil }
    return saved
  }

  // If a genuine initial sync reports no canonical save, a prior installation's
  // staged backup can be recovered. A canonical backup always takes precedence.
  func receiveCloud(initialSyncComplete: Bool = false) {
    if initialSyncComplete { hasConfirmedInitialSync = true }
    if record.pendingID != nil {
      if let remote = decode(cloudKey) {
        restore(remote, settle: true)
        return
      }
      let previous = cloud.keys()
        .filter { $0.hasPrefix(stagingPrefix) && $0 != stagingKey }
        .compactMap { key -> (String, Record)? in decode(key).map { (key, $0) } }
        .sorted { ($0.1.updatedAt ?? 0) > ($1.1.updatedAt ?? 0) }
        .first
      if let (key, remote) = previous, record.stagedBaselineID == nil {
        restore(remote, settle: hasConfirmedInitialSync, stagedBaseline: key)
      }
      if hasConfirmedInitialSync, record.pendingID != nil {
        // No previous canonical game exists. Promote this install's saved game.
        // If a staged save was recovered, its ledger is already included.
        guard record.game != nil else { return }
        do { try settleCurrent() }
        catch { NSLog("DominoWords: unable to finalize iCloud backup") }
      }
      return
    }
    guard let remote = decode(cloudKey),
          (remote.updatedAt ?? 0) > (record.updatedAt ?? 0), !changedThisSession else { return }
    restore(remote, settle: true)
  }

  private func restore(_ remote: Record, settle: Bool, stagedBaseline: String? = nil) {
    let oldKey = stagingKey
    let wasPending = record.pendingID != nil
    var merged = remote
    if wasPending {
      // Replay only verified transactions not found in the older save, and debit
      // hints used before synchronization. Preserve the earlier campaign itself.
      // A reinstall may itself have been deleted before its pending transactions
      // reached the canonical save. Reconcile every visible staging journal.
      var journalCredits = record.pendingCredits ?? [:]
      var journalSpends = record.pendingSpendIDs ?? []
      for key in cloud.keys() where key.hasPrefix(stagingPrefix) && key != stagingKey {
        guard let staged = decode(key) else { continue }
        for (id, credit) in staged.pendingCredits ?? [:] { journalCredits[id] = credit }
        journalSpends.formUnion(staged.pendingSpendIDs ?? [])
      }
      for (id, credit) in journalCredits {
        guard !merged.delivered.contains(id), Self.amounts.indices.contains(credit.index),
              credit.quantity > 0 else { continue }
        merged.delivered.insert(id)
        merged.paid += Self.amounts[credit.index] * credit.quantity
        merged.packs[credit.index] += credit.quantity
      }
      let spentIDs = journalSpends.subtracting(merged.appliedSpendIDs ?? [])
      let spent = min(spentIDs.count, merged.free + merged.paid)
      merged.appliedSpendIDs = (merged.appliedSpendIDs ?? []).union(spentIDs)
      let freeUsed = min(merged.free, spent)
      merged.free -= freeUsed
      merged.paid -= spent - freeUsed
      merged.revision = max(record.revision, merged.revision) + 1
      merged.updatedAt = max(Date().timeIntervalSince1970, (remote.updatedAt ?? 0) + 0.001)
    }
    if settle {
      merged.pendingID = nil
      merged.pendingCredits = nil
      merged.pendingSpendIDs = nil
      merged.stagedBaselineID = nil
    } else {
      // Until the server confirms the baseline, retain the current install's
      // unique staging identity and journal, including the recovered staging journal.
      merged.pendingID = record.pendingID
      var credits = remote.pendingCredits ?? [:]
      var spends = remote.pendingSpendIDs ?? []
      for source in [record] + cloud.keys().filter({ $0.hasPrefix(stagingPrefix) && $0 != stagingKey }).compactMap({ decode($0) }) {
        for (id, credit) in source.pendingCredits ?? [:] { credits[id] = credit }
        spends.formUnion(source.pendingSpendIDs ?? [])
      }
      merged.pendingCredits = credits
      merged.pendingSpendIDs = spends
      merged.stagedBaselineID = stagedBaseline ?? record.stagedBaselineID
    }
    do {
      let data = try JSONEncoder().encode(merged)
      try data.write(to: url, options: .atomic)
      record = merged
      generation += 1
      restoredGame = merged.game
      if wasPending {
        changedThisSession = true
        publish(data)
        if settle, let oldKey { cloud.remove(oldKey) }
      }
    } catch { NSLog("DominoWords: could not restore iCloud save") }
  }

  private func settleCurrent() throws {
    let oldKey = stagingKey
    var next = record
    next.pendingID = nil
    next.pendingCredits = nil
    next.pendingSpendIDs = nil
    next.stagedBaselineID = nil
    try persist(next)
    if let oldKey { cloud.remove(oldKey) }
  }

  private func publish(_ data: Data) {
    guard data.count <= 900_000 else {
      NSLog("DominoWords: save exceeds iCloud key-value backup budget; local save retained")
      return
    }
    cloud.set(data, forKey: stagingKey ?? cloudKey)
    cloud.synchronize()
  }

  func validateGeneration(_ expected: Int) throws {
    guard generation == expected else { throw StoreError.staleSave }
  }

  func save(game: String, bootstrap: Bool) throws {
    guard record.game != game else { return }
    var next = record
    next.game = game
    if bootstrap {
      guard record.game == nil || ((record.updatedAt ?? 0) == 0 && restoredGame == nil) else { return }
      if hasConfirmedInitialSync || (record.updatedAt ?? 0) > 0 {
        try persist(next)
        if hasConfirmedInitialSync, record.pendingID != nil { try settleCurrent() }
        return
      }
      next.updatedAt = 0
      try JSONEncoder().encode(next).write(to: url, options: .atomic)
      record = next
    } else {
      try persist(next)
      if hasConfirmedInitialSync, record.pendingID != nil { try settleCurrent() }
    }
  }

  func spend(_ amount: Int, game: String) throws {
    guard amount == 1, record.free + record.paid >= amount else {
      throw StoreError.invalidSpend
    }
    var next = record
    let freeUsed = min(next.free, amount)
    next.free -= freeUsed
    next.paid -= amount - freeUsed
    next.game = game
    next.revision += 1
    if next.pendingID != nil {
      let id = UUID().uuidString
      next.pendingSpendIDs = (next.pendingSpendIDs ?? []).union([id])
      next.appliedSpendIDs = (next.appliedSpendIDs ?? []).union([id])
    }
    try persist(next)
  }

  func credit(id: String, productID: String, quantity: Int) throws {
    guard let index = Self.productIDs.firstIndex(of: productID), quantity > 0 else {
      throw StoreError.unknownProduct
    }
    guard !record.delivered.contains(id) else { return }
    var next = record
    next.delivered.insert(id)
    next.paid += Self.amounts[index] * quantity
    next.packs[index] += quantity
    if next.pendingID != nil {
      var credits = next.pendingCredits ?? [:]
      credits[id] = PendingCredit(index: index, quantity: quantity)
      next.pendingCredits = credits
    }
    next.revision += 1
    try persist(next)
  }

  private func persist(_ next: Record) throws {
    var snapshot = next
    snapshot.updatedAt = max(Date().timeIntervalSince1970, (record.updatedAt ?? 0) + 0.001)
    let data = try JSONEncoder().encode(snapshot)
    try data.write(to: url, options: .atomic)
    record = snapshot
    changedThisSession = true
    restoredGame = nil
    publish(data)
  }
}

enum StoreError: Error {
  case unknownProduct, invalidSpend, unverified, purchaseInProgress, missingGame, staleSave
}

#if !LEDGER_TEST
@objc(DominoWordsStore)
final class DominoWordsStore: RCTEventEmitter {
  @MainActor private var ledger: HintLedger?
  @MainActor private var catalog = [String: Product]()
  @MainActor private var purchasing = false
  @MainActor private var hasListeners = false
  @MainActor private var updates: Task<Void, Never>?

  override static func requiresMainQueueSetup() -> Bool { true }

  override func supportedEvents() -> [String]! { ["DominoWordsBalance"] }

  override func startObserving() {
    Task { @MainActor in hasListeners = true }
  }

  override func stopObserving() {
    Task { @MainActor in hasListeners = false }
  }

  @MainActor
  private func currentLedger() throws -> HintLedger {
    if let ledger { return ledger }
    let folder = try FileManager.default.url(
      for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
    )
    let created = try HintLedger(folder: folder.appendingPathComponent("DominoWords", isDirectory: true))
    ledger = created
    NotificationCenter.default.addObserver(self, selector: #selector(cloudChanged(_:)),
      name: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
      object: NSUbiquitousKeyValueStore.default)
    created.syncCloud()
    return created
  }

  @objc private func cloudChanged(_ notification: Notification) {
    let reason = (notification.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? NSNumber)?.intValue
    let initial = reason == NSUbiquitousKeyValueStoreInitialSyncChange
    Task { @MainActor in
      guard let ledger else { return }
      ledger.receiveCloud(initialSyncComplete: initial)
      if hasListeners { sendEvent(withName: "DominoWordsBalance", body: ledger.balance) }
    }
  }

  @MainActor
  private func listen() {
    guard updates == nil else { return }
    updates = Task { [weak self] in
      for await result in Transaction.updates {
        guard let self else { return }
        do { try await self.deliver(result) }
        catch { NSLog("DominoWords: StoreKit update remains unfinished") }
      }
    }
  }

  @MainActor
  private func recover() async {
    for await result in Transaction.unfinished {
      do { try await deliver(result) }
      catch { NSLog("DominoWords: StoreKit transaction remains unfinished") }
    }
  }

  @MainActor
  private func deliver(_ result: VerificationResult<Transaction>) async throws {
    guard case let .verified(transaction) = result else { throw StoreError.unverified }
    let ledger = try currentLedger()
    try ledger.credit(
      id: String(transaction.id), productID: transaction.productID,
      quantity: transaction.purchasedQuantity
    )
    if hasListeners { sendEvent(withName: "DominoWordsBalance", body: ledger.balance) }
    await transaction.finish()
  }

  private func run(
    _ resolve: @escaping RCTPromiseResolveBlock,
    _ reject: @escaping RCTPromiseRejectBlock,
    _ operation: @escaping @MainActor () async throws -> Any?
  ) {
    Task { @MainActor in
      do { resolve(try await operation()) }
      catch { reject("DOMINO_WORDS_STORE", nil, error) }
    }
  }

  @objc(session:rejecter:)
  func session(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      self.listen()
      let ledger = try self.currentLedger()
      guard let url = Bundle.main.url(forResource: "Game", withExtension: "html") else {
        throw StoreError.missingGame
      }
      let html = try String(contentsOf: url, encoding: .utf8)
      // An offline store should never delay the first playable frame.
      Task { @MainActor in await self.recover() }
      var session: [String: Any] = ["html": html, "balance": ledger.balance]
      session["game"] = ledger.record.game
      return session
    }
  }

  @objc(refresh:rejecter:)
  func refresh(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      let ledger = try self.currentLedger()
      ledger.syncCloud()
      await self.recover()
      return ledger.balance
    }
  }

  @objc(products:rejecter:)
  func products(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      let products = try await Product.products(for: HintLedger.productIDs)
      self.catalog = Dictionary(uniqueKeysWithValues: products.map { ($0.id, $0) })
      return HintLedger.productIDs.compactMap { id -> [String: Any]? in
        guard let product = self.catalog[id],
              let index = HintLedger.productIDs.firstIndex(of: id) else { return nil }
        return ["id": id, "amount": HintLedger.amounts[index], "price": product.displayPrice]
      }
    }
  }

  @objc(purchase:resolver:rejecter:)
  func purchase(_ id: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      guard let product = self.catalog[id] else { throw StoreError.unknownProduct }
      guard !self.purchasing else { throw StoreError.purchaseInProgress }
      self.purchasing = true
      defer { self.purchasing = false }
      let status: String
      switch try await product.purchase() {
      case .success(let result):
        try await self.deliver(result)
        status = "purchased"
      case .pending: status = "pending"
      case .userCancelled: status = "cancelled"
      @unknown default: throw StoreError.unverified
      }
      return ["status": status, "balance": try self.currentLedger().balance] as [String: Any]
    }
  }

  @objc(spend:game:generation:resolver:rejecter:)
  func spend(_ amount: NSNumber, game: String, generation: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      let ledger = try self.currentLedger()
      try ledger.validateGeneration(generation.intValue)
      try ledger.spend(amount.intValue, game: game)
      return ledger.balance
    }
  }

  @objc(save:bootstrap:generation:resolver:rejecter:)
  func save(_ game: String, bootstrap: Bool, generation: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      let ledger = try self.currentLedger()
      try ledger.validateGeneration(generation.intValue)
      try ledger.save(game: game, bootstrap: bootstrap)
      return nil
    }
  }
}

#endif

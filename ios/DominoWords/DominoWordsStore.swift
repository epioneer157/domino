import Foundation
import React
import StoreKit

@MainActor
final class HintLedger {
  struct Record: Codable {
    var free = 5
    var paid = 0
    var packs = [0, 0, 0]
    var delivered: Set<String> = []
    var revision = 0
    var game: String?
  }

  static let productIDs = [
    "com.epioneer.dominowords.hints.5",
    "com.epioneer.dominowords.hints.15",
    "com.epioneer.dominowords.hints.40",
  ]
  static let amounts = [5, 15, 40]

  private let url: URL
  private(set) var record: Record

  init(folder: URL) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    url = folder.appendingPathComponent("state.json")
    do {
      record = try JSONDecoder().decode(Record.self, from: Data(contentsOf: url))
    } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
      record = Record()
    }
  }

  var balance: [String: Any] {
    ["free": record.free, "paid": record.paid,
     "packs": record.packs, "revision": record.revision]
  }

  func save(game: String) throws {
    guard record.game != game else { return }
    var next = record
    next.game = game
    try persist(next)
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
    next.revision += 1
    try persist(next)
  }

  private func persist(_ next: Record) throws {
    try JSONEncoder().encode(next).write(to: url, options: .atomic)
    record = next
  }
}

enum StoreError: Error {
  case unknownProduct, invalidSpend, unverified, purchaseInProgress, missingGame
}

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
    return created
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
      await self.recover()
      return try self.currentLedger().balance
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

  @objc(spend:game:resolver:rejecter:)
  func spend(_ amount: NSNumber, game: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      let ledger = try self.currentLedger()
      try ledger.spend(amount.intValue, game: game)
      return ledger.balance
    }
  }

  @objc(save:resolver:rejecter:)
  func save(_ game: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      try self.currentLedger().save(game: game)
      return nil
    }
  }
}

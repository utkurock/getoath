import Foundation
import Observation
import stellarsdk

@MainActor
@Observable
final class AppModel {
    private(set) var keyPair: KeyPair?
    /// XLM and USDC; nil before the account is funded.
    private(set) var balances: Balances?
    private(set) var pools: [Pool] = []
    private(set) var account: AccountInfo?
    private(set) var transfers: [WalletActivity] = []
    var onboarded: Bool { didSet { UserDefaults.standard.set(onboarded, forKey: "onboarded") } }
    var pendingPairURL: URL?
    /// Full-screen flows (the pool screen) hide the tab bar.
    var tabBarHidden = false
    /// Navigation path of the Pools tab, so other screens can open a pool.
    var poolPath: [Pool] = []
    /// Pools committed from this phone that the server has not indexed yet.
    private(set) var pendingCommits: Set<Int> = []
    /// Apple Health steps that count today: since the commit in a step pool, else since 00:00 UTC. Nil until read.
    private(set) var steps: Int?
    /// Motion & Fitness is off or Apple Health was never asked; the wallet offers to fix it.
    private(set) var stepAccessNeeded = false
    @ObservationIgnored private var postedSteps: Int?
    /// Where the live pedometer count starts, and the last counts from a full read and from it.
    @ObservationIgnored private var liveStart: Date?
    @ObservationIgnored private var readSteps = 0
    @ObservationIgnored private var liveSteps = 0
    /// A step proof is on its way to the server.
    private(set) var provingSteps = false
    @ObservationIgnored private var stepProof: Task<ProofResult, Error>?
    /// Step pools whose proof the server turned down: no automatic one goes again, Prove steps still sends one.
    @ObservationIgnored private var turnedDown: Set<Int> = []
    @ObservationIgnored private var nextAutoProof = Date.distantPast
    /// Why registering this iPhone with the account failed; nil while it works or has not been tried.
    private(set) var linkError: String?
    @ObservationIgnored private var linking = false

    let recorder = ActivityRecorder()
    @ObservationIgnored private let walkStore = WalkStore()
    /// Walks recorded here.
    private(set) var savedWalks: [SavedWalk] = []
    @ObservationIgnored private let api = API()

    init() {
        savedWalks = walkStore.walks
        keyPair = AccountKey.load()
        onboarded = UserDefaults.standard.bool(forKey: "onboarded") && AccountKey.load() != nil
    }

    var address: String? { keyPair?.accountId }
    var linked: Bool { account?.linked ?? false }
    var entries: [Entry] { account?.entries ?? [] }

    /// Today's oath: an entry whose pool has not closed yet.
    var activeEntry: Entry? {
        let now = Int(Date().timeIntervalSince1970)
        return entries.first { ($0.pool.status == .open || $0.pool.status == .proving) && $0.pool.closesAt > now }
    }

    /// Result cards the user closed, by pool id.
    private(set) var dismissedResults = Set(UserDefaults.standard.array(forKey: "dismissedResults") as? [Int] ?? []) {
        didSet { UserDefaults.standard.set(Array(dismissedResults), forKey: "dismissedResults") }
    }

    /// Walks and runs recorded here, newest first.
    var activities: [Activity] { savedWalks.map(Activity.init) }

    /// Pool days that have closed, newest first: what each one paid or burned.
    var closedEntries: [Entry] {
        let now = Int(Date().timeIntervalSince1970)
        return entries.filter { $0.pool.closesAt <= now }
    }

    /// Keeps the current recording in the history and copies it to Apple Health.
    func saveWalk() {
        guard let walk = recorder.snapshot() else { return }
        walkStore.add(walk)
        savedWalks = walkStore.walks
        Task { await Health.shared.saveWorkout(walk, running: Activity(walk).kind == .run) }
    }

    /// Stakes, payouts and burns from pools, merged with plain transfers, newest first.
    var activity: [WalletActivity] {
        var items = transfers
        for e in entries {
            let pool = e.pool
            let staked = Date(timeIntervalSince1970: TimeInterval(e.committedAt ?? pool.opensAt))
            items.append(WalletActivity(id: "stake-\(pool.id)", kind: .staked, title: "Staked", date: staked, amount: -pool.stakeAmount, asset: pool.asset, detail: pool.name))
            let settled = Date(timeIntervalSince1970: TimeInterval(pool.settlesAt))
            if let paid = e.paid {
                items.append(WalletActivity(id: "paid-\(pool.id)", kind: .payout, title: "Payout", date: settled, amount: Amount.decimal(paid), asset: pool.asset, detail: pool.name))
            } else if e.result == .burned {
                items.append(WalletActivity(id: "burn-\(pool.id)", kind: .burned, title: "Burned", date: settled, amount: 0, asset: pool.asset, detail: pool.name))
            }
        }
        return items.sorted { $0.date > $1.date }
    }

    /// Totals for the wallet summary, one set per asset.
    struct Totals {
        let inPlay: Decimal
        let won: Decimal
        let burned: Decimal
    }

    func totals(in asset: Asset) -> Totals {
        let mine = entries.filter { $0.pool.asset == asset }
        return Totals(
            inPlay: mine.filter { $0.result == .pending }.reduce(0) { $0 + $1.pool.stakeAmount },
            won: mine.compactMap { e in e.paid.map { Amount.decimal($0) - e.pool.stakeAmount } }.reduce(0, +),
            burned: mine.filter { $0.result == .burned }.reduce(0) { $0 + $1.pool.stakeAmount }
        )
    }

    /// XLM always; USDC once there is a USDC oath.
    var assetsInPlay: [Asset] {
        Asset.allCases.filter { asset in asset == .XLM || entries.contains { $0.pool.asset == asset } }
    }

    /// Today's step pool, while it can still be proven.
    var stepEntry: Entry? {
        activeEntry.flatMap { $0.pool.isSteps && $0.state == .committed ? $0 : nil }
    }

    /// Where today's steps start counting: the step pool's start, else 00:00 UTC.
    var stepsStart: Date {
        if let pool = stepEntry?.pool { return stepsStart(for: pool) }
        let now = Int(Date().timeIntervalSince1970)
        return Date(timeIntervalSince1970: TimeInterval(now - now % 86_400))
    }

    /// Where a step pool's steps start counting: the later of its day's start and the commit.
    func stepsStart(for pool: Pool) -> Date {
        let dayStart = pool.closesAt - pool.closesAt % 86_400
        let committedAt = entry(for: pool)?.committedAt ?? Int(Date().timeIntervalSince1970)
        return Date(timeIntervalSince1970: TimeInterval(max(dayStart, committedAt)))
    }

    /// The latest oath whose pool has closed, kept or lost, until its card is closed.
    var lastResult: Entry? {
        let now = Int(Date().timeIntervalSince1970)
        // Only the latest: closing it does not bring back an older day.
        guard let latest = entries.first(where: { $0.pool.closesAt <= now }) else { return nil }
        return dismissedResults.contains(latest.poolId) ? nil : latest
    }

    func dismissResult(_ entry: Entry) {
        dismissedResults.insert(entry.poolId)
    }

    func entry(for pool: Pool) -> Entry? { entries.first { $0.poolId == pool.id } }

    func isIn(_ pool: Pool) -> Bool { entry(for: pool) != nil || pendingCommits.contains(pool.id) }

    /// The other pool this account is in on the pool's UTC day. One pool a day, across XLM and USDC.
    func otherPoolSameDay(as pool: Pool) -> Pool? {
        let day = { (p: Pool) in p.closesAt / 86_400 }
        let joined = entries.map(\.pool) + pools.filter { pendingCommits.contains($0.id) }
        return joined.first { $0.id != pool.id && day($0) == day(pool) }
    }

    /// The freshest copy of a pool.
    func current(_ pool: Pool) -> Pool { pools.first { $0.id == pool.id } ?? pool }

    // MARK: Loading

    func refresh() async {
        async let pools = try? api.pools()
        if let address {
            async let account = try? api.account(address)
            async let balances = try? Stellar.balances(of: address)
            async let transfers = try? Stellar.transfers(of: address)
            if let a = await account { self.account = a }
            // nil: request failed, keep the last value. .some(nil): account not funded yet.
            if case .some(let b) = await balances { self.balances = b }
            if let t = await transfers { self.transfers = t }
        }
        if let p = await pools { self.pools = p }
        await ensureLinked()
        await refreshSteps()
    }

    /// Reads today's steps, follows the pedometer live, and shares them with the web app while a step pool is on.
    func refreshSteps() async {
        // Wait for the account: until its entries are known, the count would start at 00:00 UTC
        // and drop once a commit moves the start.
        guard keyPair != nil, account != nil else { return }
        let health = Health.shared
        stepAccessNeeded = await health.needsAccess()
        let start = stepsStart
        if liveStart != start {
            liveStart = start
            readSteps = 0
            liveSteps = 0
            health.followSteps(since: start) { [weak self] count in
                guard let self, self.liveStart == start else { return }
                self.liveSteps = count
                self.steps = max(self.readSteps, count)
                self.proveWhenDone()
            }
        }
        guard let read = await health.walking(since: start), liveStart == start else { return }
        readSteps = read.steps
        steps = max(readSteps, liveSteps)
        if let pool = stepEntry?.pool, linked, let steps, steps != postedSteps {
            await postProgress(pool: pool, meters: 0, steps: steps)
            postedSteps = steps
        }
        proveWhenDone()
    }

    /// Sends the proof of today's step pool once the count reaches the goal, so no stake burns over a
    /// tap that was forgotten. It runs while OATH is open. A proof that fails to arrive goes again
    /// after a pause; one the server turns down does not, and Prove steps is still there.
    private func proveWhenDone() {
        guard let pool = stepEntry?.pool, linked, let steps, steps >= pool.goal,
              stepProof == nil, !turnedDown.contains(pool.id), Date() >= nextAutoProof else { return }
        nextAutoProof = Date().addingTimeInterval(20)
        Task { _ = try? await submitSteps(for: pool) }
    }

    // MARK: Wallet

    func createWallet() async throws {
        let pair = try AccountKey.create()
        keyPair = pair
        try await Stellar.fundWithFriendbot(pair.accountId)
        await refresh()
    }

    func importWallet(seed: String) async throws {
        keyPair = try AccountKey.importSeed(seed)
        await refresh()
    }

    func fund() async throws {
        guard let address else { return }
        try await Stellar.fundWithFriendbot(address)
        await refresh()
    }

    func addUSDC() async throws {
        guard let keyPair else { return }
        try await Stellar.addUSDC(with: keyPair)
        await refresh()
    }

    /// Asks for Motion & Fitness and Apple Health again and reads the steps.
    func allowSteps() async {
        try? await Health.shared.requestAccess()
        await refreshSteps()
    }

    func signOut() {
        recorder.reset()
        Health.shared.stopFollowingSteps()
        liveStart = nil
        AccountKey.remove()
        DeviceKey.reset()
        AppAttest.reset()
        keyPair = nil
        account = nil
        balances = nil
        steps = nil
        postedSteps = nil
        turnedDown = []
        linkError = nil
        onboarded = false
    }

    // MARK: Device

    /// Registers this iPhone as the account's verifier, so it can commit and prove. It happens on its own;
    /// after a failure it waits for `retryLink`.
    func ensureLinked() async {
        guard onboarded, keyPair != nil, let account, !account.linked, !linking, linkError == nil else { return }
        linking = true
        defer { linking = false }
        do { try await linkDevice() } catch { linkError = error.localizedDescription }
    }

    func retryLink() async {
        linkError = nil
        await ensureLinked()
    }

    /// Unlinks this iPhone, which also signs out the web, then forgets the wallet.
    func removeWallet() async {
        if linked { try? await unlinkDevice() }
        signOut()
    }

    func linkDevice() async throws {
        guard let keyPair else { return }
        try await api.linkDevice(address: keyPair.accountId) { AccountKey.signMessage($0, with: keyPair) }
        await refresh()
    }

    func unlinkDevice() async throws {
        guard let keyPair else { return }
        try await api.unlinkDevice(address: keyPair.accountId) { AccountKey.signMessage($0, with: keyPair) }
        await refresh()
    }

    /// Confirms a web pairing from a scanned `oath://pair?id=…&secret=…` code.
    func pair(with url: URL) async throws {
        guard let address,
              url.scheme == "oath", url.host == "pair",
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let id = items.first(where: { $0.name == "id" })?.value,
              let secret = items.first(where: { $0.name == "secret" })?.value
        else { throw OathError.invalidPairingCode }
        if !linked { try await linkDevice() }
        try await fromThisPhone { try await api.confirmPairing(address: address, id: id, secret: secret) }
    }

    /// What the server answers when the keys it holds for the account are not this iPhone's: the app
    /// was reinstalled, or the account was set up on another phone since.
    private static let notThisPhone: Set<String> = ["device_not_linked", "bad_signature", "assertion_invalid", "attestation_required"]

    /// Sends a request signed by this iPhone. If the server turns its keys down, the account key
    /// registers this iPhone again and the request goes once more.
    private func fromThisPhone<T>(_ request: () async throws -> T) async throws -> T {
        do {
            return try await request()
        } catch OathError.server(let code) where Self.notThisPhone.contains(code) {
            try await linkDevice()
            return try await request()
        }
    }

    // MARK: Pools

    func commit(to pool: Pool) async throws {
        guard let keyPair else { return }
        try await Stellar.commit(to: pool, with: keyPair)
        pendingCommits.insert(pool.id)
        await refresh()
        // The indexer sees the commit within a few seconds.
        Task {
            for _ in 0..<5 where entry(for: pool) == nil {
                try? await Task.sleep(for: .seconds(3))
                await refresh()
            }
            pendingCommits.remove(pool.id)
        }
    }

    func postProgress(pool: Pool, meters: Double, steps: Int) async {
        guard let address else { return }
        try? await api.progress(address: address, poolId: pool.id, meters: meters, steps: steps)
    }

    /// Proves a recorded run or walk.
    func submitRecording(for pool: Pool) async throws -> ProofResult {
        guard let address, let startedAt = recorder.startedAt else { throw OathError.server("no_activity") }
        let vehicle = await Health.shared.vehicleSeconds(since: startedAt)
        let proof = ActivityProof(
            address: address,
            poolId: pool.id,
            startedAt: startedAt,
            endedAt: Date(),
            meters: recorder.meters,
            steps: recorder.steps,
            splits: recorder.allSplits,
            automotiveSeconds: vehicle.automotive,
            cyclingSeconds: vehicle.cycling
        )
        let result = try await submit(proof)
        if result.accepted {
            saveWalk()
            recorder.reset()
        }
        await refresh()
        return result
    }

    /// Proves a step pool from today's Apple Health totals. One proof goes at a time: asking while one
    /// is on its way (from the Prove screen, or the automatic proof) gets that one's answer.
    func submitSteps(for pool: Pool) async throws -> ProofResult {
        if let stepProof { return try await stepProof.value }
        let proof = Task { try await sendSteps(for: pool) }
        stepProof = proof
        provingSteps = true
        defer {
            stepProof = nil
            provingSteps = false
        }
        let result = try await proof.value
        if !result.accepted { turnedDown.insert(pool.id) }
        return result
    }

    private func sendSteps(for pool: Pool) async throws -> ProofResult {
        guard let address else { throw OathError.server("no_activity") }
        let since = stepsStart(for: pool)
        let health = Health.shared
        guard let walk = await health.walking(since: since) else { throw OathError.server("health_unavailable") }
        let vehicle = await health.vehicleSeconds(since: since)
        let proof = ActivityProof(
            address: address,
            poolId: pool.id,
            startedAt: since,
            endedAt: Date(),
            meters: walk.meters,
            steps: walk.steps,
            splits: [],
            automotiveSeconds: vehicle.automotive,
            cyclingSeconds: vehicle.cycling
        )
        let result = try await submit(proof)
        await refresh()
        return result
    }

    /// Submits a proof, waiting briefly if the server has not seen the commit yet.
    private func submit(_ proof: ActivityProof) async throws -> ProofResult {
        for attempt in 0..<6 {
            do {
                return try await fromThisPhone { try await api.submitProof(proof) }
            } catch OathError.server("commit_pending") where attempt < 5 {
                try await Task.sleep(for: .seconds(5))
            }
        }
        throw OathError.server("commit_pending")
    }
}

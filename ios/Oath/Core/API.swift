import Foundation

/// What a pool stakes. Each asset has its own pool contract.
enum Asset: String, Codable, CaseIterable { case XLM, USDC }

struct Pool: Codable, Identifiable, Hashable {
    enum Kind: String, Codable { case run, walk, run_walk, steps }
    enum Status: String, Codable { case upcoming, open, proving, settled }

    /// The API's id. USDC pools have ids of their own, above a billion.
    let id: Int
    let asset: Asset
    let contractId: String
    /// The pool's id in its contract.
    let chainId: Int
    let name: String
    let kind: Kind
    let goal: Int
    let stake: String
    let opensAt: Int
    let closesAt: Int
    let settlesAt: Int
    let feeBps: Int
    let committed: Int
    let finished: Int
    let pot: String
    let share: String
    let status: Status

    var isSteps: Bool { kind == .steps }
    var stakeAmount: Decimal { Amount.decimal(stake) }
    /// "20 XLM", "2 USDC".
    var stakeText: String { "\(Amount.short(stake)) \(asset.rawValue)" }


    var badge: String { "\(goal / 1000)K" }
    var goalText: String { isSteps ? "\(goal.formatted()) steps" : String(format: "%.2f km", Double(goal) / 1000) }
}

struct Entry: Codable, Identifiable, Hashable {
    enum State: String, Codable { case committed, finished, paid }
    enum Result: String, Codable { case pending, kept, burned }

    let poolId: Int
    let state: State
    let paid: String?
    let committedAt: Int?
    let result: Result
    let pool: Pool

    var id: Int { poolId }
}

struct AccountInfo: Codable {
    let address: String
    let linked: Bool
    let entries: [Entry]
}

struct ProofResult: Codable {
    let accepted: Bool
    let reason: String?
    let txHash: String?
}

/// Amounts in seven-decimal units: stroops for XLM, and USDC on Stellar has seven too.
enum Amount {
    static func decimal(_ stroops: String) -> Decimal {
        (Decimal(string: stroops) ?? 0) / 10_000_000
    }

    static func format(_ value: Decimal, decimals: Int = 2) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "en_US_POSIX")
        f.usesGroupingSeparator = true
        f.groupingSeparator = ","
        f.groupingSize = 3
        f.minimumFractionDigits = decimals
        f.maximumFractionDigits = decimals
        return f.string(from: value as NSDecimalNumber) ?? "0"
    }

    static func short(_ stroops: String) -> String {
        short(decimal(stroops))
    }

    /// Whole numbers without decimals, the rest with two.
    static func short(_ value: Decimal) -> String {
        value == value.rounded(0) ? format(value, decimals: 0) : format(value)
    }
}

extension Decimal {
    func rounded(_ scale: Int) -> Decimal {
        var source = self
        var out = Decimal()
        NSDecimalRound(&out, &source, scale, .plain)
        return out
    }
}

/// Talks to the OATH API. Requests from this phone are signed with the device key.
struct API {
    var base = Config.apiURL

    private struct ErrorBody: Decodable { let error: String }

    private func send<T: Decodable>(_ path: String, method: String = "GET", body: Data? = nil) async throws -> T {
        var request = URLRequest(url: base.appendingPathComponent(path))
        request.httpMethod = method
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 30
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw OathError.network
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            throw OathError.server((try? JSONDecoder().decode(ErrorBody.self, from: data))?.error ?? "http_\(status)")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func json(_ object: [String: Any]) throws -> Data {
        try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    }

    /// Wraps a payload as `{ payload: "<json>", signature: "<device signature>", assertion: "<App Attest>" }`.
    private func signed(_ payload: [String: Any]) async throws -> Data {
        let raw = String(decoding: try json(payload), as: UTF8.self)
        var body: [String: Any] = ["payload": raw, "signature": try DeviceKey.sign(raw)]
        if let assertion = try await AppAttest.assertion(for: raw) { body["assertion"] = assertion }
        return try json(body)
    }

    private static var now: Int { Int(Date().timeIntervalSince1970) }

    func pools() async throws -> [Pool] {
        struct Body: Decodable { let pools: [Pool] }
        let body: Body = try await send("pools")
        return body.pools
    }

    func account(_ address: String) async throws -> AccountInfo {
        try await send("accounts/\(address)")
    }

    func linkDevice(address: String, sign: (String) -> String) async throws {
        struct Body: Decodable { let linked: Bool }
        struct Challenge: Decodable { let challenge: String }
        let publicKey = try DeviceKey.publicKeyBase64()
        var body: [String: Any] = [:]
        var attestedKey: String?
        if AppAttest.isSupported {
            let challenge: Challenge = try await send("devices/challenge", method: "POST")
            if let a = try await AppAttest.attest("oath:attest:\(address):\(publicKey):\(challenge.challenge)") {
                body["attestation"] = ["keyId": a.keyId, "object": a.object, "challenge": challenge.challenge]
                attestedKey = a.keyId
            }
        }
        let ts = Self.now
        body.merge([
            "address": address, "publicKey": publicKey, "timestamp": ts,
            "signature": sign("oath:link:\(address):\(publicKey):\(ts)"),
        ]) { _, new in new }
        let _: Body = try await send("devices/link", method: "POST", body: try json(body))
        AppAttest.save(keyId: attestedKey)
    }

    func unlinkDevice(address: String, sign: (String) -> String) async throws {
        struct Body: Decodable { let linked: Bool }
        let ts = Self.now
        let _: Body = try await send("devices/unlink", method: "POST", body: try json([
            "address": address, "timestamp": ts, "signature": sign("oath:unlink:\(address):\(ts)"),
        ]))
    }

    func confirmPairing(address: String, id: String, secret: String) async throws {
        struct Body: Decodable { let paired: Bool }
        let _: Body = try await send("pairings/confirm", method: "POST", body: try await signed([
            "address": address, "id": id, "secret": secret, "ts": Self.now,
        ]))
    }

    func progress(address: String, poolId: Int, meters: Double, steps: Int) async throws {
        struct Body: Decodable { let ok: Bool }
        let _: Body = try await send("progress", method: "POST", body: try await signed([
            "address": address, "poolId": poolId, "meters": meters.rounded(), "steps": steps, "ts": Self.now,
        ]))
    }

    func submitProof(_ proof: ActivityProof) async throws -> ProofResult {
        try await send("proofs", method: "POST", body: try await signed(proof.payload))
    }
}

/// The summary of one activity that the server checks. The route itself stays on the phone.
struct ActivityProof {
    let address: String
    let poolId: Int
    let startedAt: Date
    let endedAt: Date
    let meters: Double
    let steps: Int
    let splits: [(meters: Double, seconds: Double)]
    let automotiveSeconds: Double
    let cyclingSeconds: Double

    var payload: [String: Any] {
        [
            "address": address,
            "poolId": poolId,
            "nonce": UUID().uuidString.replacingOccurrences(of: "-", with: ""),
            "startedAt": Int(startedAt.timeIntervalSince1970),
            "endedAt": Int(endedAt.timeIntervalSince1970),
            "meters": (meters * 10).rounded() / 10,
            "steps": steps,
            "splits": splits.map { ["meters": ($0.meters * 10).rounded() / 10, "seconds": max(1, $0.seconds.rounded())] },
            "motion": ["automotiveSeconds": automotiveSeconds.rounded(), "cyclingSeconds": cyclingSeconds.rounded()],
        ]
    }
}

/// One line in the wallet's activity list.
struct WalletActivity: Identifiable, Hashable {
    enum Kind { case funded, received, sent, staked, payout, burned }

    let id: String
    let kind: Kind
    let title: String
    let date: Date
    /// Signed change; zero for events that move nothing (a burned stake was already staked).
    let amount: Decimal
    var asset: Asset = .XLM
    var detail: String? = nil
}

import Foundation
import stellarsdk

/// What the account holds. USDC is nil until the account trusts it.
struct Balances: Equatable {
    var xlm: Decimal
    var usdc: Decimal?

    func of(_ asset: Asset) -> Decimal? { asset == .XLM ? xlm : usdc }
}

/// Wallet operations on Stellar testnet.
enum Stellar {
    private struct HorizonBalance: Decodable {
        let asset_type: String
        let asset_code: String?
        let asset_issuer: String?
        let balance: String

        var isUSDC: Bool { asset_code == "USDC" && asset_issuer == Config.usdcIssuer }
    }

    /// XLM and USDC, or nil when the account is not funded yet.
    static func balances(of address: String) async throws -> Balances? {
        struct Account: Decodable { let balances: [HorizonBalance] }
        let url = URL(string: "\(Config.horizonURL)/accounts/\(address)")!
        let (data, response) = try await URLSession.shared.data(from: url)
        if (response as? HTTPURLResponse)?.statusCode == 404 { return nil }
        let account = try JSONDecoder().decode(Account.self, from: data)
        let native = account.balances.first { $0.asset_type == "native" }?.balance ?? "0"
        let usdc = account.balances.first { $0.isUSDC }?.balance
        return Balances(xlm: Decimal(string: native) ?? 0, usdc: usdc.flatMap { Decimal(string: $0) })
    }

    /// Plain XLM and USDC movements on the account (funding and payments). Pool stakes and payouts
    /// come from the OATH API, which knows which pool they belong to.
    static func transfers(of address: String) async throws -> [WalletActivity] {
        struct Page: Decodable {
            struct Embedded: Decodable { let records: [Record] }
            let _embedded: Embedded
        }
        struct Record: Decodable {
            let id: String
            let type: String
            let created_at: String
            let amount: String?
            let starting_balance: String?
            let from: String?
            let to: String?
            let asset_type: String?
            let asset_code: String?
            let asset_issuer: String?
        }
        let url = URL(string: "\(Config.horizonURL)/accounts/\(address)/operations?order=desc&limit=30")!
        let (data, response) = try await URLSession.shared.data(from: url)
        if (response as? HTTPURLResponse)?.statusCode == 404 { return [] }
        let page = try JSONDecoder().decode(Page.self, from: data)
        let iso = ISO8601DateFormatter()
        return page._embedded.records.compactMap { r in
            guard let date = iso.date(from: r.created_at) else { return nil }
            let asset: Asset? = r.asset_type == "native" ? .XLM
                : r.asset_code == "USDC" && r.asset_issuer == Config.usdcIssuer ? .USDC : nil
            switch r.type {
            case "create_account":
                return WalletActivity(id: r.id, kind: .funded, title: "Funded", date: date, amount: Decimal(string: r.starting_balance ?? "0") ?? 0)
            case "payment" where asset != nil:
                let incoming = r.to == address
                let amount = Decimal(string: r.amount ?? "0") ?? 0
                return WalletActivity(id: r.id, kind: incoming ? .received : .sent, title: incoming ? "Received" : "Sent",
                                      date: date, amount: incoming ? amount : -amount, asset: asset!)
            default:
                return nil
            }
        }
    }

    static func fundWithFriendbot(_ address: String) async throws {
        var components = URLComponents(string: "https://friendbot.stellar.org/")!
        components.queryItems = [URLQueryItem(name: "addr", value: address)]
        let (_, response) = try await URLSession.shared.data(from: components.url!)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        // 400 means the account is already funded.
        guard status == 200 || status == 400 else { throw OathError.network }
    }

    /// Adds a USDC trustline, so the account can hold USDC and enter USDC pools.
    static func addUSDC(with keyPair: KeyPair) async throws {
        let sdk = StellarSDK(withHorizonUrl: Config.horizonURL)
        guard case .success(let account) = await sdk.accounts.getAccountDetails(accountId: keyPair.accountId),
              let usdc = ChangeTrustAsset(type: AssetType.ASSET_TYPE_CREDIT_ALPHANUM4, code: "USDC",
                                          issuer: try KeyPair(accountId: Config.usdcIssuer))
        else { throw OathError.network }
        let tx = try Transaction(sourceAccount: account,
                                 operations: [ChangeTrustOperation(sourceAccountId: nil, asset: usdc)],
                                 memo: Memo.none)
        try tx.sign(keyPair: keyPair, network: .testnet)
        guard case .success = await sdk.transactions.submitTransaction(transaction: tx) else { throw OathError.network }
    }

    /// Locks the pool's stake in the pool's own contract. Signed by the account key on this phone.
    static func commit(to pool: Pool, with keyPair: KeyPair) async throws {
        let client = try await SorobanClient.forClientOptions(options: ClientOptions(
            sourceAccountKeyPair: keyPair,
            contractId: pool.contractId,
            network: .testnet,
            rpcUrl: Config.rpcURL
        ))
        do {
            _ = try await client.invokeMethod(name: "commit", args: [
                .address(try SCAddressXDR(accountId: keyPair.accountId)),
                .u32(UInt32(pool.chainId)),
            ])
        } catch {
            throw CommitError(error, asset: pool.asset)
        }
    }

    struct CommitError: LocalizedError {
        let underlying: Error
        let asset: Asset
        init(_ error: Error, asset: Asset) {
            underlying = error
            self.asset = asset
        }

        /// #4–#6 and #12 come from the pool contract; #10 and #13 from the token contract moving the stake.
        var errorDescription: String? {
            let text = String(describing: underlying)
            if text.contains("#4") { return "Link this phone before entering a pool." }
            if text.contains("#5") { return "This pool is not open for commits." }
            if text.contains("#6") { return "You are already in this pool." }
            if text.contains("#12") { return "You are already in a pool today. One pool a day." }
            if text.contains("#13") || text.localizedCaseInsensitiveContains("trustline") { return "Add \(asset.rawValue) to your wallet first." }
            if text.contains("#10") || text.localizedCaseInsensitiveContains("balance") { return "Not enough \(asset.rawValue) for this stake." }
            return "The commit failed. Try again."
        }
    }
}

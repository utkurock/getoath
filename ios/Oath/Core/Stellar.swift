import Foundation
import stellarsdk

/// Wallet operations on Stellar testnet.
enum Stellar {
    /// Native balance, or nil when the account is not funded yet.
    static func balance(of address: String) async throws -> Decimal? {
        struct Account: Decodable {
            struct Balance: Decodable {
                let asset_type: String
                let balance: String
            }
            let balances: [Balance]
        }
        let url = URL(string: "\(Config.horizonURL)/accounts/\(address)")!
        let (data, response) = try await URLSession.shared.data(from: url)
        if (response as? HTTPURLResponse)?.statusCode == 404 { return nil }
        let account = try JSONDecoder().decode(Account.self, from: data)
        let native = account.balances.first { $0.asset_type == "native" }?.balance ?? "0"
        return Decimal(string: native) ?? 0
    }

    /// Plain XLM movements on the account (funding and payments). Pool stakes and payouts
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
        }
        let url = URL(string: "\(Config.horizonURL)/accounts/\(address)/operations?order=desc&limit=30")!
        let (data, response) = try await URLSession.shared.data(from: url)
        if (response as? HTTPURLResponse)?.statusCode == 404 { return [] }
        let page = try JSONDecoder().decode(Page.self, from: data)
        let iso = ISO8601DateFormatter()
        return page._embedded.records.compactMap { r in
            guard let date = iso.date(from: r.created_at) else { return nil }
            switch r.type {
            case "create_account":
                return WalletActivity(id: r.id, kind: .funded, title: "Funded", date: date, amount: Decimal(string: r.starting_balance ?? "0") ?? 0)
            case "payment" where r.asset_type == "native":
                let incoming = r.to == address
                let amount = Decimal(string: r.amount ?? "0") ?? 0
                return WalletActivity(id: r.id, kind: incoming ? .received : .sent, title: incoming ? "Received" : "Sent", date: date, amount: incoming ? amount : -amount)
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

    /// Locks the pool's stake in the contract. Signed by the account key on this phone.
    static func commit(poolId: Int, with keyPair: KeyPair) async throws {
        let client = try await SorobanClient.forClientOptions(options: ClientOptions(
            sourceAccountKeyPair: keyPair,
            contractId: Config.poolContractId,
            network: .testnet,
            rpcUrl: Config.rpcURL
        ))
        do {
            _ = try await client.invokeMethod(name: "commit", args: [
                .address(try SCAddressXDR(accountId: keyPair.accountId)),
                .u32(UInt32(poolId)),
            ])
        } catch {
            throw CommitError(error)
        }
    }

    struct CommitError: LocalizedError {
        let underlying: Error
        init(_ error: Error) { underlying = error }

        var errorDescription: String? {
            let text = String(describing: underlying)
            if text.contains("#4") { return "Link this phone before entering a pool." }
            if text.contains("#5") { return "This pool is not open for commits." }
            if text.contains("#6") { return "You are already in this pool." }
            if text.localizedCaseInsensitiveContains("balance") { return "Not enough XLM for this stake." }
            return "The commit failed. Try again."
        }
    }
}

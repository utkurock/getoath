import Foundation

enum Config {
    private static func value(_ key: String) -> String {
        (Bundle.main.object(forInfoDictionaryKey: key) as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
    }

    static let apiURL = URL(string: value("OATHApiURL").isEmpty ? "https://api.getoath.run" : value("OATHApiURL"))!
    static let rpcURL = "https://soroban-testnet.stellar.org"
    static let horizonURL = "https://horizon-testnet.stellar.org"
    static let explorerURL = "https://stellar.expert/explorer/testnet"
    static let webURL = URL(string: "https://getoath.run")!
    static let feePercent = 10
    /// Circle's USDC on testnet, and where to get some.
    static let usdcIssuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
    static let usdcFaucetURL = URL(string: "https://faucet.circle.com")!
}

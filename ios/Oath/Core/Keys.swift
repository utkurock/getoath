import CryptoKit
import Foundation
import Security
import stellarsdk

/// Minimal generic-password Keychain storage, available only while the device is unlocked.
enum Keychain {
    private static let service = "run.getoath.app"

    static func set(_ data: Data, for key: String) throws {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                   kSecAttrService as String: service,
                                   kSecAttrAccount as String: key]
        SecItemDelete(base as CFDictionary)
        var item = base
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else { throw OathError.keychain(status) }
    }

    static func get(_ key: String) -> Data? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: key,
                                    kSecReturnData as String: true]
        var out: AnyObject?
        return SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }

    static func delete(_ key: String) {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: key]
        SecItemDelete(query as CFDictionary)
    }
}

enum OathError: LocalizedError {
    case keychain(OSStatus)
    case badSecret
    case server(String)
    case network
    case invalidPairingCode

    var errorDescription: String? {
        switch self {
        case .keychain: return "Could not access the Keychain."
        case .badSecret: return "That is not a valid Stellar secret key."
        case .server(let code): return ServerMessages.text(for: code)
        case .network: return "Could not reach OATH. Check your connection."
        case .invalidPairingCode: return "That is not an OATH pairing code."
        }
    }
}

enum ServerMessages {
    static func text(for code: String) -> String {
        switch code {
        case "wallet_mismatch": return "The web app is connected to a different wallet than this phone."
        case "expired": return "That code expired. Scan the new one."
        case "not_committed": return "You are not in this pool."
        case "device_not_linked": return "This phone is not linked yet."
        case "goal_not_met": return "Not there yet. Keep going."
        case "pace", "vehicle_motion", "cadence", "stride": return "This activity doesn't look like a run or walk."
        case "outside_pool_day": return "The activity has to happen on the pool's day."
        case "before_commit": return "Only activity after you committed counts."
        case "commit_pending": return "Your commit is still confirming. Try again in a moment."
        case "proof_window_closed": return "This pool has settled."
        case "attestation_required": return "This copy of OATH can't be verified. Install it from TestFlight."
        case "attestation_invalid", "bad_challenge": return "This iPhone couldn't be verified. Try linking again."
        case "assertion_invalid": return "Link this phone again from the Wallet screen."
        default: return "Something went wrong (\(code))."
        }
    }
}

/// The Stellar account key. It signs pool commits and proves account ownership to the server.
enum AccountKey {
    private static let item = "account.seed"

    static func load() -> KeyPair? {
        guard let data = Keychain.get(item), let seed = String(data: data, encoding: .utf8) else { return nil }
        return try? KeyPair(secretSeed: seed)
    }

    static func create() throws -> KeyPair {
        let pair = try KeyPair.generateRandomKeyPair()
        try save(pair)
        return pair
    }

    static func importSeed(_ seed: String) throws -> KeyPair {
        guard let pair = try? KeyPair(secretSeed: seed.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            throw OathError.badSecret
        }
        try save(pair)
        return pair
    }

    static func remove() { Keychain.delete(item) }

    private static func save(_ pair: KeyPair) throws {
        guard let seed = pair.secretSeed else { throw OathError.badSecret }
        try Keychain.set(Data(seed.utf8), for: item)
    }

    /// SEP-53 message signature, base64.
    static func signMessage(_ message: String, with pair: KeyPair) -> String {
        let digest = SHA256.hash(data: Data(("Stellar Signed Message:\n" + message).utf8))
        return Data(pair.sign(Array(digest))).base64EncodedString()
    }
}

/// A P-256 key that never leaves this phone. It signs activity summaries and pairing confirmations.
/// Kept in the Secure Enclave when the hardware has one.
enum DeviceKey {
    private static let item = "device.key"

    private enum Stored {
        case enclave(SecureEnclave.P256.Signing.PrivateKey)
        case software(P256.Signing.PrivateKey)

        var publicKeyDER: Data {
            switch self {
            case .enclave(let k): return k.publicKey.derRepresentation
            case .software(let k): return k.publicKey.derRepresentation
            }
        }

        func sign(_ data: Data) throws -> Data {
            switch self {
            case .enclave(let k): return try k.signature(for: data).derRepresentation
            case .software(let k): return try k.signature(for: data).derRepresentation
            }
        }
    }

    private static func loadOrCreate() throws -> Stored {
        if let data = Keychain.get(item) {
            if SecureEnclave.isAvailable, let key = try? SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: data) {
                return .enclave(key)
            }
            if let key = try? P256.Signing.PrivateKey(rawRepresentation: data) { return .software(key) }
        }
        if SecureEnclave.isAvailable {
            let key = try SecureEnclave.P256.Signing.PrivateKey()
            try Keychain.set(key.dataRepresentation, for: item)
            return .enclave(key)
        }
        let key = P256.Signing.PrivateKey()
        try Keychain.set(key.rawRepresentation, for: item)
        return .software(key)
    }

    static func publicKeyBase64() throws -> String {
        try loadOrCreate().publicKeyDER.base64EncodedString()
    }

    static func sign(_ payload: String) throws -> String {
        try loadOrCreate().sign(Data(payload.utf8)).base64EncodedString()
    }

    static func reset() { Keychain.delete(item) }
}

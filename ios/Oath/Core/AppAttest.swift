import CryptoKit
import DeviceCheck
import Foundation

/// Apple App Attest: proves to the server that requests come from this app on a real iPhone.
/// Unavailable in the simulator, where the server must run with App Attest optional.
enum AppAttest {
    private static let item = "appattest.keyId"

    static var isSupported: Bool { DCAppAttestService.shared.isSupported }

    private static var keyId: String? {
        Keychain.get(item).flatMap { String(data: $0, encoding: .utf8) }
    }

    private static func hash(_ text: String) -> Data {
        Data(SHA256.hash(data: Data(text.utf8)))
    }

    /// Creates a new key and attests it over `clientData`. Nil where App Attest is unavailable.
    static func attest(_ clientData: String) async throws -> (keyId: String, object: String)? {
        guard isSupported else { return nil }
        let service = DCAppAttestService.shared
        let keyId = try await service.generateKey()
        let object = try await service.attestKey(keyId, clientDataHash: hash(clientData))
        return (keyId, object.base64EncodedString())
    }

    /// Keeps the key once the server has accepted its attestation.
    static func save(keyId: String?) {
        if let keyId {
            try? Keychain.set(Data(keyId.utf8), for: item)
        } else {
            reset()
        }
    }

    /// Assertion over `payload`, or nil when this phone has no attested key.
    static func assertion(for payload: String) async throws -> String? {
        guard isSupported, let keyId else { return nil }
        return try await DCAppAttestService.shared
            .generateAssertion(keyId, clientDataHash: hash(payload))
            .base64EncodedString()
    }

    static func reset() { Keychain.delete(item) }
}

import Foundation
import UIKit
import Capacitor
import Security
import AuthenticationServices

@objc(MeetReadySecureAuthPlugin)
public class MeetReadySecureAuthPlugin: CAPPlugin, CAPBridgedPlugin,
  ASAuthorizationControllerDelegate,
  ASAuthorizationControllerPresentationContextProviding,
  ASWebAuthenticationPresentationContextProviding {

  public let identifier = "MeetReadySecureAuthPlugin"
  public let jsName = "MeetReadySecureAuth"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "isAppleSignInAvailable", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signInWithApple", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "openAuthSession", returnType: CAPPluginReturnPromise)
  ]

  private let keychainService = "app.meetready.mobile.auth"
  private var pendingAppleCall: CAPPluginCall?
  private var activeWebAuthSession: ASWebAuthenticationSession?

  @objc func get(_ call: CAPPluginCall) {
    guard let key = call.getString("key"), !key.isEmpty else {
      call.reject("Missing key")
      return
    }
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: keychainService,
      kSecAttrAccount as String: key,
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne
    ]
    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    if status == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8) {
      call.resolve(["value": value])
      return
    }
    call.resolve(["value": NSNull()])
  }

  @objc func set(_ call: CAPPluginCall) {
    guard let key = call.getString("key"), !key.isEmpty,
          let value = call.getString("value"),
          let data = value.data(using: .utf8) else {
      call.reject("Missing key or value")
      return
    }
    let deleteQuery: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: keychainService,
      kSecAttrAccount as String: key
    ]
    SecItemDelete(deleteQuery as CFDictionary)

    let addQuery: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: keychainService,
      kSecAttrAccount as String: key,
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    ]
    let status = SecItemAdd(addQuery as CFDictionary, nil)
    if status == errSecSuccess {
      call.resolve()
    } else {
      call.reject("Keychain save failed with status \(status)")
    }
  }

  @objc func remove(_ call: CAPPluginCall) {
    guard let key = call.getString("key"), !key.isEmpty else {
      call.reject("Missing key")
      return
    }
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: keychainService,
      kSecAttrAccount as String: key
    ]
    SecItemDelete(query as CFDictionary)
    call.resolve()
  }

  @objc func isAppleSignInAvailable(_ call: CAPPluginCall) {
    call.resolve(["available": true])
  }

  @objc func signInWithApple(_ call: CAPPluginCall) {
    DispatchQueue.main.async {
      self.pendingAppleCall = call
      let provider = ASAuthorizationAppleIDProvider()
      let request = provider.createRequest()
      request.requestedScopes = [.fullName, .email]
      if let nonce = call.getString("nonce"), !nonce.isEmpty {
        request.nonce = nonce
      }
      let controller = ASAuthorizationController(authorizationRequests: [request])
      controller.delegate = self
      controller.presentationContextProvider = self
      controller.performRequests()
    }
  }

  @objc func openAuthSession(_ call: CAPPluginCall) {
    guard let urlString = call.getString("url"), let url = URL(string: urlString) else {
      call.reject("Invalid auth URL")
      return
    }
    let callbackScheme = call.getString("callbackScheme") ?? "meetready"
    DispatchQueue.main.async {
      let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { callbackURL, error in
        self.activeWebAuthSession = nil
        if let error = error {
          call.reject(error.localizedDescription)
          return
        }
        call.resolve(["callbackUrl": callbackURL?.absoluteString ?? ""])
      }
      session.presentationContextProvider = self
      session.prefersEphemeralWebBrowserSession = false
      self.activeWebAuthSession = session
      session.start()
    }
  }

  public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    return currentPresentationAnchor()
  }

  public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    return currentPresentationAnchor()
  }

  private func currentPresentationAnchor() -> ASPresentationAnchor {
    if let window = self.bridge?.viewController?.view.window {
      return window
    }
    for scene in UIApplication.shared.connectedScenes {
      if let windowScene = scene as? UIWindowScene, let keyWindow = windowScene.windows.first(where: { $0.isKeyWindow }) {
        return keyWindow
      }
    }
    return UIWindow()
  }

  public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
    guard let call = pendingAppleCall else { return }
    pendingAppleCall = nil
    guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
          let tokenData = credential.identityToken,
          let identityToken = String(data: tokenData, encoding: .utf8) else {
      call.reject("Missing Apple identity token")
      return
    }
    var result: [String: Any] = [
      "identityToken": identityToken,
      "userIdentifier": credential.user
    ]
    if let authCodeData = credential.authorizationCode,
       let authCode = String(data: authCodeData, encoding: .utf8) {
      result["authorizationCode"] = authCode
    }
    if let email = credential.email {
      result["email"] = email
    }
    if let fullName = credential.fullName {
      let formatted = PersonNameComponentsFormatter.localizedString(from: fullName, style: .default).trimmingCharacters(in: .whitespacesAndNewlines)
      if !formatted.isEmpty {
        result["fullName"] = formatted
      }
    }
    call.resolve(result)
  }

  public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
    guard let call = pendingAppleCall else { return }
    pendingAppleCall = nil
    call.reject(error.localizedDescription)
  }
}

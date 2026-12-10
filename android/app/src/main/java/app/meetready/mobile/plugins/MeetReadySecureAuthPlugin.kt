package app.meetready.mobile.plugins

import android.content.SharedPreferences
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "MeetReadySecureAuth")
class MeetReadySecureAuthPlugin : Plugin() {

    private val encryptedPrefs: SharedPreferences by lazy {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "meetready_secure_auth",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    @PluginMethod
    fun get(call: PluginCall) {
        val key = call.getString("key")?.trim()
        if (key.isNullOrEmpty()) {
            call.reject("Missing key")
            return
        }
        val value = encryptedPrefs.getString(key, null)
        val res = JSObject()
        if (value != null) {
            res.put("value", value)
        } else {
            res.put("value", JSObject.NULL)
        }
        call.resolve(res)
    }

    @PluginMethod
    fun set(call: PluginCall) {
        val key = call.getString("key")?.trim()
        val value = call.getString("value")
        if (key.isNullOrEmpty() || value == null) {
            call.reject("Missing key or value")
            return
        }
        encryptedPrefs.edit().putString(key, value).apply()
        call.resolve()
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val key = call.getString("key")?.trim()
        if (key.isNullOrEmpty()) {
            call.reject("Missing key")
            return
        }
        encryptedPrefs.edit().remove(key).apply()
        call.resolve()
    }

    @PluginMethod
    fun isAppleSignInAvailable(call: PluginCall) {
        val res = JSObject()
        res.put("available", false)
        call.resolve(res)
    }

    @PluginMethod
    fun openAuthSession(call: PluginCall) {
        val url = call.getString("url")?.trim()
        if (url.isNullOrEmpty()) {
            call.reject("Invalid auth URL")
            return
        }
        activity.runOnUiThread {
            try {
                val customTabsIntent = CustomTabsIntent.Builder()
                    .setShowTitle(true)
                    .build()
                customTabsIntent.launchUrl(activity, Uri.parse(url))
                val res = JSObject()
                res.put("callbackUrl", "")
                call.resolve(res)
            } catch (e: Exception) {
                call.reject(e.message ?: "Unable to launch Chrome Custom Tab")
            }
        }
    }
}

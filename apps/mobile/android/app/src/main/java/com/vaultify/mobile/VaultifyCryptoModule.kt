package com.vaultify.mobile

import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileNotFoundException
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Native off-thread PBKDF2-HMAC-SHA256 module for React Native Android.
 * Executes 600,000-iteration key derivation on a background thread pool so the
 * Hermes JS/UI thread remains completely responsive during registration and unlock.
 */
class VaultifyCryptoModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val executor = Executors.newCachedThreadPool()

  override fun getName(): String = "VaultifyCrypto"

  override fun initialize() {
    super.initialize()
    Log.i("VaultifyRestore", "VaultifyCryptoModule initialized (native bridge ready)")
  }

  /**
   * Privacy-safe restore diagnostic logger for release Logcat (`adb logcat -s VaultifyRestore`).
   * Rejects logging raw secret material by convention; callers pass sanitized metadata only.
   */
  @ReactMethod
  fun logRestoreDiagnostic(stage: String, detail: String?) {
    val cleanStage = stage.take(120)
    val cleanDetail = (detail ?: "").take(300)
    if (cleanDetail.isNotEmpty()) {
      Log.i("VaultifyRestore", "$cleanStage | $cleanDetail")
    } else {
      Log.i("VaultifyRestore", cleanStage)
    }
  }

  @ReactMethod
  fun derivePbkdf2Sha256(
    passwordB64: String,
    saltB64: String,
    iterations: Int,
    keyLengthBytes: Int,
    promise: Promise
  ) {
    if (iterations < 1000) {
      promise.reject("INVALID_ITERATIONS", "PBKDF2 iterations must be >= 1000")
      return
    }
    if (keyLengthBytes <= 0 || keyLengthBytes > 64) {
      promise.reject("INVALID_KEY_LENGTH", "PBKDF2 keyLengthBytes must be between 1 and 64")
      return
    }

    executor.execute {
      var passwordBytes: ByteArray? = null
      var saltBytes: ByteArray? = null
      var dk: ByteArray? = null

      try {
        passwordBytes = Base64.decode(passwordB64, Base64.DEFAULT)
        saltBytes = Base64.decode(saltB64, Base64.DEFAULT)

        val isPureAsciiNonNull =
          passwordBytes.all { b -> val v = b.toInt() and 0xff; v in 1..0x7f }

        dk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && isPureAsciiNonNull) {
          deriveWithSecretKeyFactory(passwordBytes, saltBytes, iterations, keyLengthBytes)
        } else {
          deriveWithHmacSha256(passwordBytes, saltBytes, iterations, keyLengthBytes)
        }

        val outB64 = Base64.encodeToString(dk, Base64.NO_WRAP)
        promise.resolve(outB64)
      } catch (err: Exception) {
        promise.reject("CRYPTO_KDF_ERROR", err.message ?: "Native PBKDF2 key derivation failed", err)
      } finally {
        passwordBytes?.fill(0)
        saltBytes?.fill(0)
        dk?.fill(0)
      }
    }
  }

  private fun deriveWithSecretKeyFactory(
    passwordBytes: ByteArray,
    salt: ByteArray,
    iterations: Int,
    keyLengthBytes: Int
  ): ByteArray {
    val charBuffer: CharBuffer = StandardCharsets.US_ASCII.decode(ByteBuffer.wrap(passwordBytes))
    val chars = CharArray(charBuffer.remaining())
    charBuffer.get(chars)
    val spec = PBEKeySpec(chars, salt, iterations, keyLengthBytes * 8)
    try {
      val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
      return factory.generateSecret(spec).encoded
    } finally {
      chars.fill('\u0000')
      spec.clearPassword()
    }
  }

  private fun deriveWithHmacSha256(
    passwordBytes: ByteArray,
    salt: ByteArray,
    iterations: Int,
    keyLengthBytes: Int
  ): ByteArray {
    val keySpec = SecretKeySpec(passwordBytes, "HmacSHA256")
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(keySpec)

    val hLen = mac.macLength
    val blockCount = (keyLengthBytes + hLen - 1) / hLen
    val dk = ByteArray(blockCount * hLen)
    val u = ByteArray(hLen)
    val blockBuf = ByteArray(salt.size + 4)
    System.arraycopy(salt, 0, blockBuf, 0, salt.size)

    try {
      for (blockIndex in 1..blockCount) {
        val offset = (blockIndex - 1) * hLen
        blockBuf[salt.size] = ((blockIndex ushr 24) and 0xff).toByte()
        blockBuf[salt.size + 1] = ((blockIndex ushr 16) and 0xff).toByte()
        blockBuf[salt.size + 2] = ((blockIndex ushr 8) and 0xff).toByte()
        blockBuf[salt.size + 3] = (blockIndex and 0xff).toByte()

        mac.reset()
        val u1 = mac.doFinal(blockBuf)
        System.arraycopy(u1, 0, u, 0, hLen)
        System.arraycopy(u1, 0, dk, offset, hLen)

        for (iter in 1 until iterations) {
          mac.reset()
          val nextU = mac.doFinal(u)
          System.arraycopy(nextU, 0, u, 0, hLen)
          for (j in 0 until hLen) {
            dk[offset + j] = (dk[offset + j].toInt() xor u[j].toInt()).toByte()
          }
        }
      }
      return dk.copyOf(keyLengthBytes)
    } finally {
      u.fill(0)
      blockBuf.fill(0)
    }
  }

  private fun openUriStream(uri: Uri): InputStream {
    if ("file".equals(uri.scheme, ignoreCase = true) && !uri.path.isNullOrEmpty()) {
      return FileInputStream(File(uri.path!!))
    }
    val resolver = reactApplicationContext.contentResolver
    return resolver.openInputStream(uri)
      ?: resolver.openAssetFileDescriptor(uri, "r")?.createInputStream()
      ?: throw IllegalStateException("Unable to open backup file stream")
  }

  /**
   * Computes exact byte size and SHA-256 hex digest of a file:// or content:// URI
   * without logging or returning raw file contents.
   */
  @ReactMethod
  fun inspectUriFile(uriString: String, promise: Promise) {
    val trimmed = uriString.trim()
    if (trimmed.isEmpty()) {
      promise.reject("STORAGE_INVALID_URI", "Backup file URI is empty")
      return
    }

    executor.execute {
      val maxBytes = 5 * 1024 * 1024 // 5 MB safety limit
      try {
        val uri = Uri.parse(trimmed)
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(8192)
        var total = 0
        openUriStream(uri).use { input ->
          while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            total += read
            if (total > maxBytes) {
              throw IllegalArgumentException("Backup file exceeds maximum supported size (5 MB)")
            }
            digest.update(buffer, 0, read)
          }
        }
        val shaHex = digest.digest().joinToString("") { b -> "%02x".format(b) }
        Log.i(
          "VaultifyRestore",
          "inspectUriFile scheme=${uri.scheme ?: "none"} byteSize=$total sha256=$shaHex"
        )
        val out = Arguments.createMap()
        out.putInt("byteSize", total)
        out.putString("sha256", shaHex)
        promise.resolve(out)
      } catch (notFoundErr: FileNotFoundException) {
        Log.e("VaultifyRestore", "inspectUriFile FileNotFoundException: ${notFoundErr.message}")
        promise.reject("STORAGE_FILE_NOT_FOUND", "Selected backup file could not be opened or no longer exists", notFoundErr)
      } catch (secErr: SecurityException) {
        Log.e("VaultifyRestore", "inspectUriFile SecurityException: ${secErr.message}")
        promise.reject("STORAGE_PERMISSION_DENIED", "Storage permission denied for selected backup URI", secErr)
      } catch (err: Exception) {
        Log.e("VaultifyRestore", "inspectUriFile ${err.javaClass.simpleName}: ${err.message}")
        promise.reject("STORAGE_READ_ERROR", err.message ?: "Unable to inspect selected backup file", err)
      }
    }
  }

  /**
   * Reads a UTF-8 backup file directly from an Android content:// or file:// URI
   * using ContentResolver on a background thread (supporting Downloads, WhatsApp, and SAF providers).
   */
  @ReactMethod
  fun readContentUriUtf8(uriString: String, promise: Promise) {
    val trimmed = uriString.trim()
    if (trimmed.isEmpty()) {
      promise.reject("STORAGE_INVALID_URI", "Backup file URI is empty")
      return
    }

    executor.execute {
      val maxBytes = 5 * 1024 * 1024 // 5 MB safety limit
      try {
        val uri = Uri.parse(trimmed)
        Log.i(
          "VaultifyRestore",
          "readContentUriUtf8 start scheme=${uri.scheme ?: "none"} authority=${uri.authority ?: "none"}"
        )
        val stream = openUriStream(uri)

        val out = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        var total = 0
        stream.use { input ->
          while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            total += read
            if (total > maxBytes) {
              throw IllegalArgumentException("Backup file exceeds maximum supported size (5 MB)")
            }
            out.write(buffer, 0, read)
          }
        }
        val rawBytes = out.toByteArray()
        val rawSha256 = MessageDigest.getInstance("SHA-256").digest(rawBytes).joinToString("") { b -> "%02x".format(b) }
        val rawText = String(rawBytes, StandardCharsets.UTF_8)
        val cleanText = if (rawText.startsWith("\uFEFF")) rawText.substring(1) else rawText
        Log.i(
          "VaultifyRestore",
          "readContentUriUtf8 success bytes=$total chars=${cleanText.length} sha256=$rawSha256"
        )
        promise.resolve(cleanText)
      } catch (notFoundErr: FileNotFoundException) {
        Log.e("VaultifyRestore", "readContentUriUtf8 FileNotFoundException: ${notFoundErr.message}")
        promise.reject("STORAGE_FILE_NOT_FOUND", "Selected backup file could not be opened or no longer exists", notFoundErr)
      } catch (secErr: SecurityException) {
        Log.e("VaultifyRestore", "readContentUriUtf8 SecurityException: ${secErr.message}")
        promise.reject("STORAGE_PERMISSION_DENIED", "Storage permission denied for selected backup URI", secErr)
      } catch (err: Exception) {
        Log.e("VaultifyRestore", "readContentUriUtf8 ${err.javaClass.simpleName}: ${err.message}")
        promise.reject("STORAGE_READ_ERROR", err.message ?: "Unable to read selected backup file", err)
      }
    }
  }

  /**
   * Writes UTF-8 encrypted backup JSON to an Android SAF content:// URI on a background thread,
   * supporting all DocumentsProvider authorities (ExternalStorage, Downloads, OEM file managers).
   */
  @ReactMethod
  fun writeContentUriUtf8(uriString: String, utf8Content: String, promise: Promise) {
    val trimmed = uriString.trim()
    if (trimmed.isEmpty()) {
      promise.reject("STORAGE_INVALID_URI", "Destination backup URI is empty")
      return
    }

    executor.execute {
      try {
        val uri = Uri.parse(trimmed)
        val resolver = reactApplicationContext.contentResolver
        val stream = try {
          resolver.openOutputStream(uri, "wt")
        } catch (_: Exception) {
          resolver.openOutputStream(uri, "w")
        } ?: throw IllegalStateException("Unable to open destination backup output stream")

        val bytes = utf8Content.toByteArray(StandardCharsets.UTF_8)
        stream.use { out ->
          out.write(bytes)
          out.flush()
        }
        promise.resolve(true)
      } catch (notFoundErr: FileNotFoundException) {
        promise.reject("STORAGE_FILE_NOT_FOUND", "Destination backup location could not be opened", notFoundErr)
      } catch (secErr: SecurityException) {
        promise.reject("STORAGE_PERMISSION_DENIED", "Storage permission denied writing backup URI", secErr)
      } catch (err: Exception) {
        promise.reject("STORAGE_WRITE_ERROR", err.message ?: "Unable to write encrypted backup file", err)
      }
    }
  }
}


package com.xinsd.apiforge.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Set;
import java.util.regex.Pattern;

@Service
public class CryptoService {
  private static final Pattern SECRET = Pattern.compile("(?i)(password|token|secret|authorization|api[_-]?key)\\s*[:=]\\s*[^\\s,;]+");
  /** 凭据在响应 DTO 中的统一掩码；更新请求携带该值或空串表示沿用原凭据。 */
  public static final String MASK = "********";
  private static final Set<String> KNOWN_DEFAULT_KEYS = Set.of(
      "apiforge-dev-crypto-key-32b!!",
      "change-me",
      "change-me-at-least-16-bytes"
  );
  private final byte[] key;
  private final SecureRandom random = new SecureRandom();

  public CryptoService(@Value("${app.crypto.key}") String rawKey) {
    if (rawKey == null || rawKey.isBlank() || KNOWN_DEFAULT_KEYS.contains(rawKey) || rawKey.length() < 16) {
      throw new IllegalStateException(
          "APP_CRYPTO_KEY 未配置或为不安全的默认值：请设置至少 16 位的随机密钥后重启（历史密文将无法用新密钥解密，请先导出备份）");
    }
    try {
      this.key = MessageDigest.getInstance("SHA-256").digest(rawKey.getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) {
      throw new IllegalStateException("无法初始化加密密钥", e);
    }
  }

  public String encrypt(String plain) {
    if (plain == null || plain.isEmpty()) {
      return plain;
    }
    if (plain.startsWith("enc:")) {
      return plain;
    }
    try {
      byte[] iv = new byte[12];
      random.nextBytes(iv);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
      byte[] encrypted = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
      ByteBuffer buffer = ByteBuffer.allocate(iv.length + encrypted.length);
      buffer.put(iv);
      buffer.put(encrypted);
      return "enc:" + Base64.getEncoder().encodeToString(buffer.array());
    } catch (Exception e) {
      throw new IllegalStateException("加密失败", e);
    }
  }

  public String decrypt(String stored) {
    if (stored == null || stored.isEmpty() || !stored.startsWith("enc:")) {
      return stored;
    }
    try {
      byte[] data = Base64.getDecoder().decode(stored.substring(4));
      ByteBuffer buffer = ByteBuffer.wrap(data);
      byte[] iv = new byte[12];
      buffer.get(iv);
      byte[] encrypted = new byte[buffer.remaining()];
      buffer.get(encrypted);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
      return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
    } catch (Exception e) {
      throw new IllegalStateException("解密失败", e);
    }
  }

  public String redact(String text) {
    if (text == null) {
      return null;
    }
    return SECRET.matcher(text).replaceAll("$1=***");
  }

  public String maskSecret(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    return MASK;
  }

  public boolean isMasked(String value) {
    return MASK.equals(value);
  }
}

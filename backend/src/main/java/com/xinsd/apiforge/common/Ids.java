package com.xinsd.apiforge.common;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

public final class Ids {
  private static final String ALPHABET = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict";
  private static final SecureRandom RANDOM = new SecureRandom();

  private Ids() {}

  public static String nanoid() {
    return nanoid(12);
  }

  public static String nanoid(int size) {
    char[] chars = new char[size];
    byte[] bytes = new byte[size];
    RANDOM.nextBytes(bytes);
    for (int i = 0; i < size; i++) {
      chars[i] = ALPHABET.charAt(bytes[i] & 63);
    }
    return new String(chars);
  }

  public static String nowIso() {
    return Instant.now().toString();
  }

  public static Map<String, Object> error(String message) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("error", message);
    return body;
  }
}

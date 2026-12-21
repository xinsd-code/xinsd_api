package com.xinsd.apiforge.module.auth;

import com.xinsd.apiforge.common.Jsons;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** 使用服务端配置核验个人口令并确定操作者，客户端不能指定身份。 */
@Component
public final class AdminCredentials {
  private final Map<String, String> passwords = new LinkedHashMap<>();
  private final String defaultUser;

  public AdminCredentials(@Value("${app.auth.password:}") String shared,
                          @Value("${app.auth.named-passwords:}") String named,
                          @Value("${app.session.default-user}") String defaultUser) {
    this.defaultUser = defaultUser;
    if (named.isBlank()) {
      if (!shared.isBlank()) passwords.put(defaultUser, shared);
      return;
    }
    Object parsed = Jsons.parse(named);
    if (!(parsed instanceof Map<?, ?> accounts) || accounts.isEmpty()) {
      throw new IllegalArgumentException("个人口令配置需要非空的 JSON 对象");
    }
    for (var account : accounts.entrySet()) {
      if (!(account.getKey() instanceof String user) || !user.matches("[A-Za-z0-9_.@-]{1,64}")
          || user.equalsIgnoreCase(defaultUser) || passwords.keySet().stream().anyMatch(user::equalsIgnoreCase) || !(account.getValue() instanceof String password)
          || password.isBlank() || password.equals(shared) || passwords.containsValue(password)) {
        throw new IllegalArgumentException("个人账号需要独立的用户标识和口令");
      }
      passwords.put(user, password);
    }
  }

  public boolean enabled() { return !passwords.isEmpty(); }

  public boolean acceptsSession(String user) {
    return enabled() ? passwords.containsKey(user) : defaultUser.equals(user);
  }

  public String authenticate(String supplied) {
    if (supplied == null || supplied.isBlank()) return null;
    byte[] actual = supplied.getBytes(StandardCharsets.UTF_8);
    for (var account : passwords.entrySet()) {
      if (MessageDigest.isEqual(account.getValue().getBytes(StandardCharsets.UTF_8), actual)) return account.getKey();
    }
    return null;
  }
}

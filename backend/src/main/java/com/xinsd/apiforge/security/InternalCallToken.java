package com.xinsd.apiforge.security;

import com.xinsd.apiforge.common.Ids;
import org.springframework.stereotype.Component;

/** 进程内自调用凭证。只在启动时生成，不进入对外响应。 */
@Component
public class InternalCallToken {
  public static final String HEADER = "X-Api-Forge-Internal";

  private final String value = Ids.nanoid(32);

  public String value() {
    return value;
  }

  public boolean matches(String header) {
    return header != null && header.equals(value);
  }
}

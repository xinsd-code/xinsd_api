package com.xinsd.apiforge.common;

/** 出站或驱动抛出的原始失败。公开运行时入口不把 message 回给调用方。 */
public class UpstreamException extends ApiException {
  public UpstreamException(String message) {
    super(400, message == null || message.isBlank() ? "出站请求失败" : message);
  }
}

package com.xinsd.apiforge.common;

import com.xinsd.apiforge.security.ApiForgeKeyFilter;
import com.xinsd.apiforge.security.CryptoService;
import com.xinsd.apiforge.security.RequestPaths;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {
  private static final Logger LOG = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  private final CryptoService cryptoService;

  public GlobalExceptionHandler(CryptoService cryptoService) {
    this.cryptoService = cryptoService;
  }

  @ExceptionHandler(ApiException.class)
  public ResponseEntity<Map<String, Object>> handleApi(ApiException ex, HttpServletRequest request) {
    if (ex instanceof UpstreamException && runtime(request)) {
      LOG.warn("运行时上游失败已隐藏: {}", ex.getMessage());
      return ResponseEntity.status(ex.getStatus()).body(Ids.error("请求无法完成"));
    }
    return ResponseEntity.status(ex.getStatus()).body(Ids.error(cryptoService.redact(ex.getMessage())));
  }

  @ExceptionHandler(IllegalArgumentException.class)
  public ResponseEntity<Map<String, Object>> handleIllegal(IllegalArgumentException ex, HttpServletRequest request) {
    LOG.warn("非法请求参数: {}", ex.getMessage());
    if (runtime(request)) {
      return ResponseEntity.status(400).body(Ids.error("请求无法完成"));
    }
    return ResponseEntity.status(400).body(Ids.error(cryptoService.redact(ex.getMessage() == null ? "Bad Request" : ex.getMessage())));
  }

  /** /mock /db-api /api-forward /open 的调用方只有密钥，驱动和出站的原始错误不能原样返回。 */
  private static boolean runtime(HttpServletRequest request) {
    return request != null && ApiForgeKeyFilter.targetOf(RequestPaths.canonical(request)) != null;
  }

  /** 未匹配路径此前落入 handleOther 返回 500，易误导排障（GAP-51）；统一给 404。 */
  @ExceptionHandler({NoHandlerFoundException.class, NoResourceFoundException.class})
  public ResponseEntity<Map<String, Object>> handleNotFound(Exception ex) {
    LOG.warn("请求路径不存在: {}", ex.getMessage());
    return ResponseEntity.status(404).body(Ids.error("接口不存在"));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  public ResponseEntity<Map<String, Object>> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
    LOG.warn("请求方法不支持: {}", ex.getMessage());
    return ResponseEntity.status(405).body(Ids.error("请求方法不支持"));
  }

  /** 请求体与 DTO 类型不匹配（如 responseBody 传 JSON 对象而非字符串）此前为 500，统一 400。 */
  @ExceptionHandler(HttpMessageNotReadableException.class)
  public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException ex) {
    LOG.warn("请求体解析失败: {}", ex.getMessage());
    return ResponseEntity.status(400).body(Ids.error("请求体格式不正确（JSON 解析失败，请检查字段类型）"));
  }

  /** 必填参数缺失、路径/查询参数类型不匹配（如 /versions/undefined）不是 IllegalArgumentException，此前落入兜底的 500。 */
  @ExceptionHandler({ServletRequestBindingException.class, MethodArgumentTypeMismatchException.class})
  public ResponseEntity<Map<String, Object>> handleParameterBinding(Exception ex, HttpServletRequest request) {
    LOG.warn("请求参数不合法: {}", ex.getMessage());
    if (runtime(request)) {
      return ResponseEntity.status(400).body(Ids.error("请求无法完成"));
    }
    String message;
    if (ex instanceof MissingServletRequestParameterException missing) {
      message = "缺少必填参数：" + missing.getParameterName();
    } else if (ex instanceof MethodArgumentTypeMismatchException mismatch) {
      message = "参数 " + mismatch.getName() + " 的值不合法";
    } else {
      message = "请求参数不合法";
    }
    return ResponseEntity.status(400).body(Ids.error(message));
  }

  @ExceptionHandler(Exception.class)
  public ResponseEntity<Map<String, Object>> handleOther(Exception ex) {
    // 500 固定文案：异常消息可能含 SQL 片段/表名/host 等内部信息，持有 api-forge-key 的调用方仍不应借此探测内部细节
    LOG.error("未处理异常", ex);
    return ResponseEntity.status(500).body(Ids.error("Internal Server Error"));
  }
}

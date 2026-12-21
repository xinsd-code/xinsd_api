package com.xinsd.openruntime;

import com.xinsd.apiforge.integration.RuntimeRequest;
import com.xinsd.apiforge.module.mock.MockRuntime;
import com.xinsd.apiforge.module.official.OfficialApiService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 正式接口的对外入口。api-forge-key 由现有过滤器校验，调用量由现有日志写入。 */
@RestController
public class OfficialRuntimeController {
  private final OfficialApiService officialApiService;

  public OfficialRuntimeController(OfficialApiService officialApiService) {
    this.officialApiService = officialApiService;
  }

  @RequestMapping(path = "/health", method = RequestMethod.GET)
  public Map<String, String> health() {
    return Map.of("status", "ok", "service", "apiforge-runtime");
  }

  @RequestMapping(path = "/open/**")
  public ResponseEntity<?> runtime(HttpServletRequest request, HttpServletResponse response) throws Exception {
    ResponseEntity<?> result = officialApiService.runtime(RuntimeRequest.from(request, "/open"));
    if (MockRuntime.writeStreamingTo(result, response)) {
      return null;
    }
    return result;
  }
}

package com.xinsd.apiforge.common;

import com.xinsd.apiforge.security.CryptoService;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 必填参数缺失、路径/查询参数类型不匹配（如 /versions/undefined）此前落入兜底的 500，应统一 400 */
class GlobalExceptionHandlerTest {
  @RestController
  static class ProbeController {
    @GetMapping("/probe/windows") public String windows(@RequestParam String projectAppId) { return projectAppId; }
    @GetMapping("/probe/versions/{id}") public String version(@PathVariable Long id) { return String.valueOf(id); }
    @GetMapping("/mock/probe") public String runtime(@RequestParam String required) { return required; }
  }

  private final GlobalExceptionHandler handler = new GlobalExceptionHandler(mock(CryptoService.class));
  private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new ProbeController()).setControllerAdvice(handler).build();

  @Test void missingRequiredParameterIs400() throws Exception {
    mvc.perform(get("/probe/windows")).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("缺少必填参数：projectAppId"));
  }

  @Test void pathVariableTypeMismatchIs400() throws Exception {
    mvc.perform(get("/probe/versions/undefined")).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("参数 id 的值不合法"));
  }

  @Test void runtimeRoutesStillHideParameterNames() throws Exception {
    mvc.perform(get("/mock/probe")).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("请求无法完成"));
  }
}

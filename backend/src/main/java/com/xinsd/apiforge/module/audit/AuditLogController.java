package com.xinsd.apiforge.module.audit;

import com.xinsd.apiforge.common.Values;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class AuditLogController {
  private final AuditService auditService;

  public AuditLogController(AuditService auditService) {
    this.auditService = auditService;
  }

  @RequestMapping(path = "/api/audit-logs", method = RequestMethod.GET)
  public Map<String, Object> search(
      @RequestParam(required = false) String module,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "20") int size
  ) {
    return auditService.search(Values.trim(module, ""), page, size);
  }
}

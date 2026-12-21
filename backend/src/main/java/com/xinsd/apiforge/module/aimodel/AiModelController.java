package com.xinsd.apiforge.module.aimodel;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.module.aimodel.dto.AiModelRequest;
import com.xinsd.apiforge.module.aimodel.dto.AiModelResponse;
import com.xinsd.apiforge.module.aimodel.dto.AiModelSummary;
import com.xinsd.apiforge.module.aimodel.dto.AiModelValidation;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class AiModelController {
  private final AiModelService aiModelService;

  public AiModelController(AiModelService aiModelService) {
    this.aiModelService = aiModelService;
  }

  @RequestMapping(path = "/api/ai-models", method = RequestMethod.GET)
  public List<AiModelSummary> list() {
    return aiModelService.list();
  }

  @RequestMapping(path = "/api/ai-models", method = RequestMethod.POST)
  public ResponseEntity<AiModelSummary> create(@RequestBody AiModelRequest body) {
    return ResponseEntity.status(201).body(aiModelService.create(body));
  }

  @RequestMapping(path = "/api/ai-models/{id}", method = RequestMethod.GET)
  public AiModelResponse get(@PathVariable String id) {
    return aiModelService.get(id);
  }

  @RequestMapping(path = "/api/ai-models/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public AiModelSummary update(@PathVariable String id, @RequestBody AiModelRequest body) {
    return aiModelService.update(id, body);
  }

  @RequestMapping(path = "/api/ai-models/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    aiModelService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/ai-models/validate", method = RequestMethod.POST)
  public AiModelValidation validate(@RequestBody AiModelRequest body) {
    return aiModelService.validate(body);
  }
}

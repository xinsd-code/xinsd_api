package com.xinsd.apiforge.module.nl2data;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.module.nl2data.dto.Nl2DataExecuteRequest;
import com.xinsd.apiforge.module.nl2data.dto.Nl2DataExecuteResponse;
import com.xinsd.apiforge.module.nl2data.dto.Nl2DataHistoryRequest;
import com.xinsd.apiforge.module.nl2data.dto.Nl2DataHistoryResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class Nl2DataController {
  private final Nl2DataService nl2DataService;

  public Nl2DataController(Nl2DataService nl2DataService) {
    this.nl2DataService = nl2DataService;
  }

  @RequestMapping(path = "/api/nl2data", method = RequestMethod.POST)
  public Map<String, Object> chat(@RequestBody Map<String, Object> body) {
    return nl2DataService.chat(body);
  }

  @RequestMapping(path = "/api/nl2data/execute", method = RequestMethod.POST)
  public Nl2DataExecuteResponse execute(@RequestBody Nl2DataExecuteRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("databaseInstanceId", body.databaseInstanceId());
    payload.put("sql", body.sql());
    return Nl2DataExecuteResponse.from(nl2DataService.execute(payload));
  }

  @RequestMapping(path = "/api/nl2data/history", method = RequestMethod.GET)
  public List<Nl2DataHistoryResponse> history() {
    return nl2DataService.history().stream().map(Nl2DataHistoryResponse::from).toList();
  }

  @RequestMapping(path = "/api/nl2data/history", method = RequestMethod.POST)
  public ResponseEntity<Nl2DataHistoryResponse> createHistory(@RequestBody Nl2DataHistoryRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    if (body.id() != null) payload.put("id", body.id());
    if (body.timestamp() != null) payload.put("timestamp", body.timestamp());
    if (body.question() != null) payload.put("question", body.question());
    if (body.title() != null) payload.put("title", body.title());
    if (body.trigger() != null) payload.put("trigger", body.trigger());
    if (body.sql() != null) payload.put("sql", body.sql());
    if (body.summary() != null) payload.put("summary", body.summary());
    if (body.datasource() != null) payload.put("datasource", body.datasource());
    if (body.engine() != null) payload.put("engine", body.engine());
    if (body.columns() != null) payload.put("columns", body.columns());
    if (body.rows() != null) payload.put("rows", body.rows());
    if (body.prompt() != null) payload.put("prompt", body.prompt());
    return ResponseEntity.status(201).body(Nl2DataHistoryResponse.from(nl2DataService.createHistory(payload).getBody()));
  }

  @RequestMapping(path = "/api/nl2data/history/{id}", method = RequestMethod.DELETE)
  public SuccessResponse deleteHistory(@PathVariable String id) {
    nl2DataService.deleteHistory(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/nl2data/history/{id}/reference", method = RequestMethod.POST)
  public SuccessResponse setHistoryReference(@PathVariable String id, @RequestBody Map<String, Object> body) {
    nl2DataService.setHistoryReference(id, body);
    return SuccessResponse.ok();
  }
}

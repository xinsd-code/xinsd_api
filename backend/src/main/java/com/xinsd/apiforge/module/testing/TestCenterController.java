package com.xinsd.apiforge.module.testing;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/test-center")
public class TestCenterController {
  private final TestCenterService service;
  public TestCenterController(TestCenterService service){this.service=service;}
  @GetMapping("/cases") public List<Map<String,Object>> cases(){return service.cases();}
  @PostMapping("/cases") public ResponseEntity<Map<String,Object>> create(@RequestBody TestDefinition input){return ResponseEntity.status(201).body(service.save(null,input));}
  @PutMapping("/cases/{id}") public Map<String,Object> update(@PathVariable String id,@RequestBody TestDefinition input){return service.save(id,input);}
  @DeleteMapping("/cases/{id}") public Map<String,Object> delete(@PathVariable String id){service.delete(id);return Map.of("success",true);}
  public record RunRequest(List<String> caseIds){}
  @PostMapping("/runs") public ResponseEntity<Map<String,Object>> run(@RequestBody RunRequest body){return ResponseEntity.accepted().body(service.run(body.caseIds()));}
  @GetMapping("/runs") public List<Map<String,Object>> runs(){return service.runs();}
  @GetMapping("/runs/{id}") public Map<String,Object> report(@PathVariable String id){return service.report(id);}
}

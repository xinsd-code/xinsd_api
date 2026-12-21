package com.xinsd.apiforge.module.queryasset;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/query-library")
public class QueryAssetController {
  private final QueryAssetService service;
  public QueryAssetController(QueryAssetService service){this.service=service;}
  @GetMapping public List<Map<String,Object>> list(){return service.list();}
  @PostMapping public ResponseEntity<Map<String,Object>> create(@RequestBody QueryAsset body){return ResponseEntity.status(201).body(service.save(null,body));}
  @GetMapping("/{id}") public Map<String,Object> get(@PathVariable String id){return service.get(id);}
  @PutMapping("/{id}") public Map<String,Object> save(@PathVariable String id,@RequestBody QueryAsset body){return service.save(id,body);}
  @DeleteMapping("/{id}") public Map<String,Object> delete(@PathVariable String id){service.delete(id);return Map.of("success",true);}
  @PostMapping("/{id}/verify") public Map<String,Object> verify(@PathVariable String id){return service.verify(id);}
  @PostMapping("/{id}/execute") public Map<String,Object> execute(@PathVariable String id,@RequestBody Map<String,Object> params){return service.execute(id,params);}
  @PostMapping("/{id}/publish") public Map<String,Object> publish(@PathVariable String id,@RequestBody QueryAssetService.Publication body){return service.publish(id,body);}
}

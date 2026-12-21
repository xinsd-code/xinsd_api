package com.xinsd.apiforge.module.contract;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
public class ApiContractController {
  private final ApiContractService service;
  public ApiContractController(ApiContractService service){this.service=service;}
  @GetMapping("/api/api-contracts/targets") public List<Map<String,Object>> targets(){return service.targets();}
  @GetMapping("/api/api-contracts/generate/{officialId}") public Map<String,Object> generate(@PathVariable String officialId){return service.generate(officialId);}
  @PostMapping("/api/api-contracts/validate") public Map<String,Object> validate(@RequestBody ApiContractService.Draft input){service.validate(input);return Map.of("valid",true);}
  @GetMapping("/api/api-contracts") public List<Map<String,Object>> list(){return service.list();}
  @PostMapping("/api/api-contracts") public ResponseEntity<Map<String,Object>> create(@RequestBody ApiContractService.Draft input){return ResponseEntity.status(201).body(service.save(null,input));}
  @GetMapping("/api/api-contracts/{id}") public Map<String,Object> get(@PathVariable String id){return service.get(id);}
  @PutMapping("/api/api-contracts/{id}") public Map<String,Object> save(@PathVariable String id,@RequestBody ApiContractService.Draft input){return service.save(id,input);}
  @PostMapping("/api/api-contracts/{id}/publish") public Map<String,Object> publish(@PathVariable String id,@RequestBody ApiContractService.Publication input){return service.publish(id,input);}
  @PostMapping("/api/api-contracts/{id}/unpublish") public Map<String,Object> unpublish(@PathVariable String id){return service.unpublish(id);}
  @DeleteMapping("/api/api-contracts/{id}") public Map<String,Object> delete(@PathVariable String id){service.delete(id);return Map.of("success",true);}
  @GetMapping("/api/api-contracts/{id}/versions/{version}") public Map<String,Object> version(@PathVariable String id,@PathVariable int version){return service.version(id,version);}
  @GetMapping("/api/api-contracts/{id}/diff") public Map<String,Object> diff(@PathVariable String id,@RequestParam(defaultValue="0") int from,@RequestParam(defaultValue="0") int to){return service.compare(id,from,to);}
  @GetMapping("/api/api-contracts/{id}/openapi") public ResponseEntity<Object> export(@PathVariable String id,@RequestParam(required=false) Integer version){return download(id,version==null?service.get(id):service.version(id,version));}
  private ResponseEntity<Object> download(String id,Map<String,Object> doc){return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=contract-"+id.replaceAll("[^A-Za-z0-9_-]","")+".json").body(doc.get("specification"));}
}

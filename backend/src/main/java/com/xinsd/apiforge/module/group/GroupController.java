package com.xinsd.apiforge.module.group;

import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.module.group.dto.GroupVariable;
import com.xinsd.apiforge.module.group.dto.GroupVariablesResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@RestController
public class GroupController {
  private final GroupService groupService;

  public GroupController(GroupService groupService) {
    this.groupService = groupService;
  }

  @GetMapping("/api/groups/{name}/variables")
  public List<GroupVariable> get(@PathVariable String name) {
    return toVariables(groupService.getVariables(decode(name)));
  }

  @PutMapping("/api/groups/{name}/variables")
  public GroupVariablesResponse put(@PathVariable String name, @RequestBody Object body) {
    groupService.saveVariables(decode(name), body);
    return new GroupVariablesResponse(toVariables(groupService.getVariables(decode(name))), true);
  }

  private String decode(String name) {
    return URLDecoder.decode(name, StandardCharsets.UTF_8);
  }

  private List<GroupVariable> toVariables(List<Object> items) {
    List<GroupVariable> result = new ArrayList<>();
    for (Object item : items) {
      var map = Jsons.map(item);
      result.add(new GroupVariable(map.get("key") == null ? null : String.valueOf(map.get("key")), map.get("value") == null ? null : String.valueOf(map.get("value"))));
    }
    return result;
  }
}

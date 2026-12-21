package com.xinsd.apiforge.module.group;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.JsonColumns;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class GroupService {
  private final GroupMapper groupMapper;

  public GroupService(GroupMapper groupMapper) {
    this.groupMapper = groupMapper;
  }

  public List<Object> getVariables(String name) {
    GroupRecord record = groupMapper.findByName(name);
    return record == null ? List.of() : JsonColumns.list(record.getVariables());
  }

  public void saveVariables(String name, Object body) {
    if (!(body instanceof List<?>)) {
      throw ApiException.badRequest("Invalid format: expected array");
    }
    GroupRecord record = new GroupRecord();
    record.setName(name);
    record.setVariables(JsonColumns.writeList(body));
    groupMapper.upsert(record);
  }
}

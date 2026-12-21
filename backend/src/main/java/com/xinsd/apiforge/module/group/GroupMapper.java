package com.xinsd.apiforge.module.group;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface GroupMapper {
  @Select("SELECT name, variables FROM api_groups WHERE name = #{name}")
  GroupRecord findByName(String name);

  @Insert("""
      INSERT INTO api_groups (name, variables) VALUES (#{name}, #{variables})
      ON DUPLICATE KEY UPDATE variables = VALUES(variables)
      """)
  void upsert(GroupRecord record);
}

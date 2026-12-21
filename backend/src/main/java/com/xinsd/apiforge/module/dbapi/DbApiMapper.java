package com.xinsd.apiforge.module.dbapi;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface DbApiMapper {
  @Select("""
      SELECT id, name, api_group AS apiGroup, description, method, path, custom_params AS customParams,
        database_instance_id AS databaseInstanceId, sql_template AS sqlTemplate, param_bindings AS paramBindings,
        created_at AS createdAt, updated_at AS updatedAt
      FROM db_apis ORDER BY created_at DESC
      """)
  List<DbApiRecord> findAll();

  @Select("""
      SELECT id, name, api_group AS apiGroup, description, method, path, custom_params AS customParams,
        database_instance_id AS databaseInstanceId, sql_template AS sqlTemplate, param_bindings AS paramBindings,
        created_at AS createdAt, updated_at AS updatedAt
      FROM db_apis WHERE id=#{id}
      """)
  DbApiRecord findById(String id);

  @Insert("""
      <script>
      <bind name="workspaceId" value="@com.xinsd.apiforge.security.SessionHolder@workspaceForInsert()" />
      INSERT INTO db_apis (workspace_id, id, name, api_group, description, method, path, custom_params, database_instance_id, sql_template, param_bindings, created_at, updated_at)
      VALUES (#{workspaceId}, #{id}, #{name}, #{apiGroup}, #{description}, #{method}, #{path}, #{customParams}, #{databaseInstanceId}, #{sqlTemplate}, #{paramBindings}, #{createdAt}, #{updatedAt})
      </script>
      """)
  void insert(DbApiRecord record);

  @Update("""
      UPDATE db_apis SET name=#{name}, api_group=#{apiGroup}, description=#{description}, method=#{method}, path=#{path},
        custom_params=#{customParams}, database_instance_id=#{databaseInstanceId}, sql_template=#{sqlTemplate},
        param_bindings=#{paramBindings}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(DbApiRecord record);

  @Delete("DELETE FROM db_apis WHERE id=#{id}")
  int delete(String id);
}

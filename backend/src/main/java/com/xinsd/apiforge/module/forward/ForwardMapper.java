package com.xinsd.apiforge.module.forward;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface ForwardMapper {
  @Select("""
      SELECT id, name, api_group AS apiGroup, description, method, path, custom_params AS customParams,
        target_type AS targetType, target_id AS targetId, target_version AS targetVersion, param_bindings AS paramBindings, orchestration,
        redis_config AS redisConfig, current_orchestration_version AS currentOrchestrationVersion, created_at AS createdAt, updated_at AS updatedAt
      FROM api_forwards ORDER BY created_at DESC
      """)
  List<ForwardRecord> findAll();

  @Select("""
      SELECT id, name, api_group AS apiGroup, description, method, path, custom_params AS customParams,
        target_type AS targetType, target_id AS targetId, target_version AS targetVersion, param_bindings AS paramBindings, orchestration,
        redis_config AS redisConfig, current_orchestration_version AS currentOrchestrationVersion, created_at AS createdAt, updated_at AS updatedAt
      FROM api_forwards WHERE id=#{id}
      """)
  ForwardRecord findById(String id);

  @Insert("""
      <script>
      <bind name="workspaceId" value="@com.xinsd.apiforge.security.SessionHolder@workspaceForInsert()" />
      INSERT INTO api_forwards (workspace_id, id, name, api_group, description, method, path, custom_params, target_type, target_id, target_version, param_bindings, orchestration, redis_config, current_orchestration_version, created_at, updated_at)
      VALUES (#{workspaceId}, #{id}, #{name}, #{apiGroup}, #{description}, #{method}, #{path}, #{customParams}, #{targetType}, #{targetId}, #{targetVersion}, #{paramBindings}, #{orchestration}, #{redisConfig}, #{currentOrchestrationVersion}, #{createdAt}, #{updatedAt})
      </script>
      """)
  void insert(ForwardRecord record);

  @Update("""
      UPDATE api_forwards SET name=#{name}, api_group=#{apiGroup}, description=#{description}, method=#{method}, path=#{path},
        custom_params=#{customParams}, target_type=#{targetType}, target_id=#{targetId}, target_version=#{targetVersion}, param_bindings=#{paramBindings},
        orchestration=#{orchestration}, redis_config=#{redisConfig}, current_orchestration_version=#{currentOrchestrationVersion}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(ForwardRecord record);

  @Delete("DELETE FROM api_forwards WHERE id=#{id}")
  int delete(String id);
}

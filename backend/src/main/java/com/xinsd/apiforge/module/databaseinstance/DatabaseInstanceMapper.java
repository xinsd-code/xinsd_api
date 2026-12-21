package com.xinsd.apiforge.module.databaseinstance;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface DatabaseInstanceMapper {
  @Select("""
      SELECT id, name, type, connection_uri AS connectionUri, username, password, owner_id AS ownerId, workspace_id AS workspaceId,
        metric_mappings AS metricMappings, semantic_model AS semanticModel, enabled_tables AS enabledTables, created_at AS createdAt, updated_at AS updatedAt
      FROM database_instances ORDER BY updated_at DESC, created_at DESC
      """)
  List<DatabaseInstanceRecord> findAll();

  @Select("""
      SELECT id, name, type, connection_uri AS connectionUri, username, password, owner_id AS ownerId, workspace_id AS workspaceId,
        metric_mappings AS metricMappings, semantic_model AS semanticModel, enabled_tables AS enabledTables, created_at AS createdAt, updated_at AS updatedAt
      FROM database_instances WHERE id = #{id}
      """)
  DatabaseInstanceRecord findById(String id);

  @Insert("""
      INSERT INTO database_instances (id, name, type, connection_uri, username, password, owner_id, workspace_id, metric_mappings, semantic_model, enabled_tables, created_at, updated_at)
      VALUES (#{id}, #{name}, #{type}, #{connectionUri}, #{username}, #{password}, #{ownerId}, #{workspaceId}, #{metricMappings}, #{semanticModel}, #{enabledTables}, #{createdAt}, #{updatedAt})
      """)
  void insert(DatabaseInstanceRecord record);

  @Update("""
      UPDATE database_instances SET name=#{name}, type=#{type}, connection_uri=#{connectionUri}, username=#{username}, password=#{password},
        owner_id=#{ownerId}, workspace_id=#{workspaceId}, metric_mappings=#{metricMappings}, semantic_model=#{semanticModel}, enabled_tables=#{enabledTables}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(DatabaseInstanceRecord record);

  @Delete("DELETE FROM database_instances WHERE id=#{id}")
  int delete(String id);
}

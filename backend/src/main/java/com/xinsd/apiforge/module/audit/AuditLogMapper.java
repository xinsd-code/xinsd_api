package com.xinsd.apiforge.module.audit;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface AuditLogMapper {
  @Insert("""
      INSERT INTO audit_logs (id, actor, agent_token_id, workspace_id, module, action, target, status, created_at)
      VALUES (#{id}, #{actor}, #{agentTokenId}, #{workspaceId}, #{module}, #{action}, #{target}, #{status}, #{createdAt})
      """)
  void insert(AuditLogRecord record);

  @Select("""
      SELECT id, actor, agent_token_id AS agentTokenId, workspace_id AS workspaceId, module, action, target, status, created_at AS createdAt
      FROM audit_logs
      WHERE workspace_id=BINARY #{workspace} AND (#{module} IS NULL OR module = #{module})
      ORDER BY created_at DESC, id DESC
      LIMIT #{limit} OFFSET #{offset}
      """)
  List<AuditLogRecord> search(@Param("workspace") String workspace, @Param("module") String module, @Param("limit") int limit, @Param("offset") int offset);

  @Select("SELECT COUNT(*) FROM audit_logs WHERE workspace_id=BINARY #{workspace} AND (#{module} IS NULL OR module = #{module})")
  long count(@Param("workspace") String workspace, @Param("module") String module);
}

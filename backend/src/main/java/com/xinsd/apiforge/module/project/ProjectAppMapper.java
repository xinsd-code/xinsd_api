package com.xinsd.apiforge.module.project;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface ProjectAppMapper {
  @Insert("""
      INSERT INTO project_apps (id, name, description, token, enabled, workspace_id, created_at, updated_at)
      VALUES (#{id}, #{name}, #{description}, #{token}, #{enabled}, #{workspaceId}, #{createdAt}, #{updatedAt})
      """)
  void insert(ProjectAppRecord record);

  @Select("""
      SELECT id, name, description, token, enabled, workspace_id AS workspaceId, created_at AS createdAt, updated_at AS updatedAt
      FROM project_apps WHERE workspace_id = #{workspaceId} ORDER BY created_at DESC
      """)
  List<ProjectAppRecord> findByWorkspace(String workspaceId);

  @Select("""
      SELECT id, name, description, token, enabled, workspace_id AS workspaceId, created_at AS createdAt, updated_at AS updatedAt
      FROM project_apps WHERE id = #{id} AND workspace_id = #{workspaceId}
      """)
  ProjectAppRecord findByIdAndWorkspace(@org.apache.ibatis.annotations.Param("id") String id, @org.apache.ibatis.annotations.Param("workspaceId") String workspaceId);

  @Select("""
      SELECT id, name, description, token, enabled, created_at AS createdAt, updated_at AS updatedAt
      FROM project_apps WHERE token = #{token}
      """)
  ProjectAppRecord findByToken(String token);

  @Update("""
      UPDATE project_apps SET name = #{name}, description = #{description}, updated_at = #{updatedAt}
      WHERE id = #{id} AND workspace_id = #{workspaceId}
      """)
  int update(ProjectAppRecord record);

  @Update("UPDATE project_apps SET enabled = #{enabled}, updated_at = #{updatedAt} WHERE id = #{id} AND workspace_id = #{workspaceId}")
  int updateEnabled(ProjectAppRecord record);

  @Update("UPDATE project_apps SET token = #{token}, updated_at = #{updatedAt} WHERE id = #{id} AND workspace_id = #{workspaceId}")
  int updateToken(ProjectAppRecord record);

  @Delete("DELETE FROM project_apps WHERE id = #{id} AND workspace_id = #{workspaceId}")
  int delete(ProjectAppRecord record);
}

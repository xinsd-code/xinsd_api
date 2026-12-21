package com.xinsd.apiforge.module.scheduledtask;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface ScheduledTaskMapper {
  @Select("""
      SELECT id, name, description, cron, enabled, api_type AS apiType, api_id AS apiId, api_version AS apiVersion,
        run_params AS runParams, mappings, database_sink AS databaseSink, redis_sink AS redisSink,
        job_handler AS jobHandler, record_path AS recordPath,
        xxl_job_id AS xxlJobId, last_run_at AS lastRunAt, last_run_status AS lastRunStatus,
        last_run_message AS lastRunMessage, workspace_id AS workspaceId, owner_id AS ownerId,
        created_at AS createdAt, updated_at AS updatedAt
      FROM scheduled_tasks
      WHERE workspace_id = #{workspaceId}
      ORDER BY updated_at DESC, created_at DESC
      """)
  List<ScheduledTaskRecord> findByWorkspace(String workspaceId);

  /** 依赖关系与删除校验用：跨 workspace 的全量任务 */
  @Select("""
      SELECT id, name, description, cron, enabled, api_type AS apiType, api_id AS apiId, api_version AS apiVersion,
        run_params AS runParams, mappings, database_sink AS databaseSink, redis_sink AS redisSink,
        job_handler AS jobHandler, record_path AS recordPath,
        xxl_job_id AS xxlJobId, last_run_at AS lastRunAt, last_run_status AS lastRunStatus,
        last_run_message AS lastRunMessage, workspace_id AS workspaceId, owner_id AS ownerId,
        created_at AS createdAt, updated_at AS updatedAt
      FROM scheduled_tasks
      ORDER BY updated_at DESC, created_at DESC
      """)
  List<ScheduledTaskRecord> findAll();

  @Select("""
      SELECT id, name, description, cron, enabled, api_type AS apiType, api_id AS apiId, api_version AS apiVersion,
        run_params AS runParams, mappings, database_sink AS databaseSink, redis_sink AS redisSink,
        job_handler AS jobHandler, record_path AS recordPath,
        xxl_job_id AS xxlJobId, last_run_at AS lastRunAt, last_run_status AS lastRunStatus,
        last_run_message AS lastRunMessage, workspace_id AS workspaceId, owner_id AS ownerId,
        created_at AS createdAt, updated_at AS updatedAt
      FROM scheduled_tasks WHERE id = #{id}
      """)
  ScheduledTaskRecord findById(String id);

  @Insert("""
      INSERT INTO scheduled_tasks (
        id, name, description, cron, enabled, api_type, api_id, api_version, run_params, mappings, database_sink, redis_sink,
        job_handler, record_path, xxl_job_id, last_run_at, last_run_status, last_run_message, workspace_id, owner_id, created_at, updated_at
      ) VALUES (
        #{id}, #{name}, #{description}, #{cron}, #{enabled}, #{apiType}, #{apiId}, #{apiVersion}, #{runParams}, #{mappings},
        #{databaseSink}, #{redisSink}, #{jobHandler}, #{recordPath}, #{xxlJobId}, #{lastRunAt}, #{lastRunStatus}, #{lastRunMessage},
        #{workspaceId}, #{ownerId}, #{createdAt}, #{updatedAt}
      )
      """)
  void insert(ScheduledTaskRecord record);

  @Update("""
      UPDATE scheduled_tasks SET
        name=#{name}, description=#{description}, cron=#{cron}, enabled=#{enabled}, api_type=#{apiType},
        api_id=#{apiId}, api_version=#{apiVersion}, run_params=#{runParams}, mappings=#{mappings}, database_sink=#{databaseSink},
        redis_sink=#{redisSink}, job_handler=#{jobHandler}, record_path=#{recordPath}, xxl_job_id=#{xxlJobId}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(ScheduledTaskRecord record);

  @Update("""
      UPDATE scheduled_tasks SET last_run_at=#{lastRunAt}, last_run_status=#{lastRunStatus}, last_run_message=#{lastRunMessage}
      WHERE id=#{id}
      """)
  int updateRun(ScheduledTaskRecord record);

  @Delete("DELETE FROM scheduled_tasks WHERE id=#{id}")
  int delete(String id);

  @Select("""
      SELECT xxl_job_id FROM scheduled_tasks
      WHERE workspace_id = #{workspaceId} AND xxl_job_id IS NOT NULL
      """)
  List<Integer> findXxlJobIds(String workspaceId);

  @Select("""
      SELECT xxl_job_id FROM scheduled_tasks WHERE xxl_job_id IS NOT NULL
      """)
  List<Integer> findAllXxlJobIds();
}

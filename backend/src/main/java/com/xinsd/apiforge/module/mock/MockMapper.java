package com.xinsd.apiforge.module.mock;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface MockMapper {
  @Select("SELECT id, name, path, method, description, enabled, request_headers AS requestHeaders, request_params AS requestParams, request_body AS requestBody, response_status AS responseStatus, response_headers AS responseHeaders, response_body AS responseBody, response_delay AS responseDelay, is_stream AS isStream, stream_config AS streamConfig, scenarios, api_group AS apiGroup, created_at AS createdAt, updated_at AS updatedAt FROM mock_apis ORDER BY created_at DESC")
  List<MockRecord> findAll();

  @Select("SELECT id, name, path, method, description, enabled, request_headers AS requestHeaders, request_params AS requestParams, request_body AS requestBody, response_status AS responseStatus, response_headers AS responseHeaders, response_body AS responseBody, response_delay AS responseDelay, is_stream AS isStream, stream_config AS streamConfig, scenarios, api_group AS apiGroup, created_at AS createdAt, updated_at AS updatedAt FROM mock_apis WHERE id = #{id}")
  MockRecord findById(String id);

  @Insert("""
      <script>
      <bind name="workspaceId" value="@com.xinsd.apiforge.security.SessionHolder@workspaceForInsert()" />
      INSERT INTO mock_apis (workspace_id, id, name, path, method, description, enabled, request_headers, request_params, request_body,
        response_status, response_headers, response_body, response_delay, is_stream, stream_config, scenarios, api_group, created_at, updated_at)
      VALUES (#{workspaceId}, #{id}, #{name}, #{path}, #{method}, #{description}, #{enabled}, #{requestHeaders}, #{requestParams}, #{requestBody},
        #{responseStatus}, #{responseHeaders}, #{responseBody}, #{responseDelay}, #{isStream}, #{streamConfig}, #{scenarios}, #{apiGroup}, #{createdAt}, #{updatedAt})
      </script>
      """)
  void insert(MockRecord record);

  @Update("""
      UPDATE mock_apis SET name=#{name}, path=#{path}, method=#{method}, description=#{description}, enabled=#{enabled},
        request_headers=#{requestHeaders}, request_params=#{requestParams}, request_body=#{requestBody},
        response_status=#{responseStatus}, response_headers=#{responseHeaders}, response_body=#{responseBody},
        response_delay=#{responseDelay}, is_stream=#{isStream}, stream_config=#{streamConfig}, scenarios=#{scenarios}, api_group=#{apiGroup}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(MockRecord record);

  @Delete("DELETE FROM mock_apis WHERE id=#{id}")
  int delete(String id);
}

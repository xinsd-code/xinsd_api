package com.xinsd.apiforge.module.apiclient;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface ApiClientMapper {
  @Select("SELECT id, agent_mock_id AS agentMockId, name, url, method, description, request_headers AS requestHeaders, request_params AS requestParams, request_body AS requestBody, sample, api_group AS apiGroup, created_at AS createdAt, updated_at AS updatedAt FROM api_clients ORDER BY created_at DESC")
  List<ApiClientRecord> findAll();

  @Select("SELECT id, agent_mock_id AS agentMockId, name, url, method, description, request_headers AS requestHeaders, request_params AS requestParams, request_body AS requestBody, sample, api_group AS apiGroup, created_at AS createdAt, updated_at AS updatedAt FROM api_clients WHERE id = #{id}")
  ApiClientRecord findById(String id);

  @Insert("""
      <script>
      <bind name="workspaceId" value="@com.xinsd.apiforge.security.SessionHolder@workspaceForInsert()" />
      INSERT INTO api_clients (workspace_id, id, name, url, method, description, request_headers, request_params, request_body, sample, api_group, created_at, updated_at)
      VALUES (#{workspaceId}, #{id}, #{name}, #{url}, #{method}, #{description}, #{requestHeaders}, #{requestParams}, #{requestBody}, #{sample}, #{apiGroup}, #{createdAt}, #{updatedAt})
      </script>
      """)
  void insert(ApiClientRecord record);

  @Update("""
      UPDATE api_clients SET name=#{name}, url=#{url}, method=#{method}, description=#{description},
        request_headers=#{requestHeaders}, request_params=#{requestParams}, request_body=#{requestBody}, sample=#{sample}, api_group=#{apiGroup}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(ApiClientRecord record);

  @Delete("DELETE FROM api_clients WHERE id=#{id}")
  int delete(String id);
}

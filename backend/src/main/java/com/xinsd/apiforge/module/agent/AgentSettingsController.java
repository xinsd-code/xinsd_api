package com.xinsd.apiforge.module.agent;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.security.SessionFilter;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.module.project.ProjectAppService;
import java.util.*;
import java.util.zip.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/agent-access")
public class AgentSettingsController {
  private final AgentAccess access;
  private final SessionFilter sessions;

  private final ProjectAppService projects;

  AgentSettingsController(AgentAccess access, SessionFilter sessions, ProjectAppService projects) {
    this.projects = projects;
    this.access = access;
    this.sessions = sessions;
  }

  @GetMapping("/tokens")
  public List<Map<String, Object>> list() {
    return access.list();
  }

  @PostMapping("/tokens")
  public ResponseEntity<?> issue(@RequestBody AgentAccess.TokenRequest body) {
    if (!sessions.isAuthEnabled())
      throw ApiException.forbidden("请先配置管理口令并登录，再签发管理令牌");
    return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(access.issue(body));
  }

  @DeleteMapping("/tokens/{id}")
  public Map<String, Boolean> revoke(@PathVariable String id) {
    access.revoke(id);
    return Map.of("revoked", true);
  }

  @GetMapping("/projects/{id}/skill.zip")
  public ResponseEntity<byte[]> projectSkill(@PathVariable String id) throws IOException {
    var project = projects.get(id);
    var routes = new ArrayList<Map<String,Object>>();
    for (var item : (List<?>) project.get("apis")) {
      var api = Jsons.map(item);
      if (Boolean.TRUE.equals(api.get("enabled"))) {
        routes.add(Map.of("name", api.get("name"), "method", api.get("method"),
            "path", api.get("externalPath"), "stream", api.get("stream")));
      }
    }
    String folder = "xinsd-project-" + HexFormat.of().formatHex(id.getBytes(StandardCharsets.UTF_8));
    var bytes = new ByteArrayOutputStream();
    try (var zip = new ZipOutputStream(bytes)) {
      zip.putNextEntry(new ZipEntry(folder + "/SKILL.md"));
      String instructions = new ClassPathResource("skills/project-template.md").getContentAsString(StandardCharsets.UTF_8);
      zip.write(instructions.replace("PROJECT_SKILL_NAME", folder).getBytes(StandardCharsets.UTF_8));
      zip.putNextEntry(new ZipEntry(folder + "/references/routes.json"));
      zip.write(Jsons.write(Map.of("project", project.get("name"), "id", id, "routes", routes)).getBytes(StandardCharsets.UTF_8));
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
        .header("Content-Disposition", "attachment; filename=" + folder + ".zip")
        .contentType(MediaType.parseMediaType("application/zip")).body(bytes.toByteArray());
  }

  @GetMapping("/skill.zip")
  public ResponseEntity<byte[]> download() throws IOException {
    var bytes = new ByteArrayOutputStream();
    try (var zip = new ZipOutputStream(bytes)) {
      for (String file :
          List.of(
              "SKILL.md", "references/contract.md", "references/orders.py", "scripts/agent.py")) {
        String path = "xinsd-api/" + file;
        ZipEntry entry = new ZipEntry(path);
        entry.setTime(0);
        zip.putNextEntry(entry);
        try (var input = new ClassPathResource("skills/" + path).getInputStream()) {
          input.transferTo(zip);
        }
        zip.closeEntry();
      }
    }
    return ResponseEntity.ok()
        .header("Content-Disposition", "attachment; filename=xinsd-api.zip")
        .contentType(MediaType.parseMediaType("application/zip"))
        .body(bytes.toByteArray());
  }
}

package com.xinsd.apiforge.module.help;

import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;

@Component
class ManualIndex {
  record Passage(String chapter, String section, String text) {}
  private record Entry(Passage passage, Set<String> title, Set<String> body) {}
  private record Hit(Entry entry, double score) {}

  private static final Pattern WORD = Pattern.compile("[a-z0-9]+|[\\p{IsHan}]+");
  private static final Set<String> COMMON = Set.of("怎么","如何","一个","什么","可以","问题","这个","需要","操作","使用","请问","然后","继续","哪些","步骤","平台");
  private final List<Entry> entries = new ArrayList<>();
  private final Map<String,Integer> frequency = new HashMap<>();

  ManualIndex() throws IOException {
    var files = new PathMatchingResourcePatternResolver().getResources("classpath*:platform-manual/*.md");
    Arrays.sort(files, Comparator.comparing(resource -> Objects.requireNonNull(resource.getFilename())));
    for (var file : files) {
      String name = Objects.requireNonNull(file.getFilename());
      boolean secondLevel = name.equals("forward.md") || name.equals("overview.md");
      String chapter = "", section = "";
      var body = new StringBuilder();
      for (String line : file.getContentAsString(StandardCharsets.UTF_8).lines().toList()) {
        if (chapter.isEmpty() && line.startsWith("# ")) {
          chapter = line.substring(2).trim();
        } else if (line.startsWith(secondLevel ? "## " : "# ")) {
          add(chapter, section, body);
          section = line.substring(line.indexOf(' ') + 1).trim();
          body.setLength(0);
        } else if (!section.isEmpty()) {
          body.append(line).append('\n');
        }
      }
      add(chapter, section, body);
    }
    if (entries.isEmpty()) throw new IOException("未找到打包的使用手册章节");
  }

  private void add(String chapter, String section, StringBuilder body) {
    if (section.isEmpty() || body.isEmpty()) return;
    var passage = new Passage(chapter, section, body.toString().strip());
    var title = terms(chapter + " " + section);
    var content = terms(passage.text());
    var all = new HashSet<>(title);
    all.addAll(content);
    all.forEach(term -> frequency.merge(term, 1, Integer::sum));
    entries.add(new Entry(passage, title, content));
  }

  private static Set<String> terms(String text) {
    var terms = new HashSet<String>();
    var matcher = WORD.matcher(text.toLowerCase(Locale.ROOT));
    while (matcher.find()) {
      String word = matcher.group();
      if (word.charAt(0) < 128) terms.add(word);
      else for (int i=1; i<word.length(); i++) terms.add(word.substring(i-1,i+1));
    }
    terms.removeAll(COMMON);
    return terms;
  }

  private double score(Entry entry, Set<String> words) {
    double total = 0;
    for (String word : words) {
      int count = frequency.getOrDefault(word, 0);
      if (count == 0) continue;
      double weight = Math.log((entries.size()+1d) / (count+.5));
      if (entry.title().contains(word)) total += 3 * weight;
      else if (entry.body().contains(word)) total += weight;
    }
    return total;
  }

  List<Passage> search(String question, String previous) {
    var words = terms(question);
    var context = terms(previous);
    // 短追问可沿用上一轮主题；明确提出新主题时以本轮命中为主。
    boolean followup = question.length() < 22 && !context.isEmpty()
        && (question.matches(".*(那|它|这个|接下来|然后|继续|刚才|上一[步轮]).*") || words.size() <= 3);
    return entries.stream().map(e -> {
      double current = score(e, words);
      double history = followup ? score(e,context) : 0;
      return new Hit(e, current + (followup ? .8 * history : 0));
    }).filter(hit -> hit.score() >= 2.5)
      .sorted(Comparator.comparingDouble(Hit::score).reversed()).limit(3)
      .map(hit -> hit.entry().passage()).toList();
  }
}

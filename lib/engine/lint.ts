// 内容引擎 v2 - 确定性质检器
//
// LLM 裁判有两个毛病：手松（分数挤在 70-85）和不稳定（同一篇两次打分差 10 分）。
// 质检器用纯规则给出可复现的硬指标，和裁判分数融合：
//   - 真人感 = 裁判 60% + 质检 40%
//   - 合规准确：命中违规承诺词直接封顶 40 分
// 同时把具体问题列出来，喂给精修阶段。

export type LintResult = {
  authenticity: number; // 0-100，去 AI 化程度
  complianceViolations: string[]; // 违规承诺（命中即严重）
  issues: string[]; // 所有问题，给精修阶段用
};

// AI 腔高频词：出现即扣分
const AI_SMELL_PHRASES = [
  "首先", "其次", "最后", "综上所述", "总而言之", "总的来说", "总之",
  "让我们", "不妨", "值得注意的是", "不难发现", "需要注意的是",
  "希望对大家有所帮助", "希望对大家有帮助", "希望这篇", "以上就是",
  "在当今", "随着", "众所周知", "毋庸置疑", "此外", "与此同时",
  "一方面", "另一方面", "从而", "进而", "旨在",
];

// 违规承诺：留学移民广告的红线（ASIC/OMARA 都盯这类表述）
const COMPLIANCE_RED_FLAGS = [
  "包过", "100%获批", "100%下签", "保证下签", "保证获邀", "保证拿PR",
  "稳拿PR", "必过", "零拒签", "包拿", "内部渠道", "加急通道保证",
  "保录取", "包录取",
];

// 真人感加分信号
const HUMAN_SIGNALS = [
  "等等", "不对", "怎么说呢", "说实话", "讲真", "emmm", "啊这", "哈哈",
  "笑死", "救命", "你懂吧", "懂的都懂", "我当时", "上周", "昨天", "前两天",
];

const SYDNEY_ANCHORS = [
  "Burwood", "Chatswood", "Hurstville", "Eastwood", "Rhodes", "Ashfield",
  "Haymarket", "Parramatta", "Coles", "Woolworths", "Opal", "CBD",
  "墨尔本", "悉尼", "布里斯班", "阿德莱德", "珀斯", "霍巴特", "堪培拉",
];

export function lintCandidate(title: string, content: string, hashtags: string[]): LintResult {
  const issues: string[] = [];
  const complianceViolations: string[] = [];
  let score = 70; // 基线

  // ── 违规承诺 ──
  const fullText = title + "\n" + content;
  for (const w of COMPLIANCE_RED_FLAGS) {
    if (fullText.includes(w)) complianceViolations.push(w);
  }
  if (complianceViolations.length > 0) {
    issues.push(`违规承诺词：${complianceViolations.join("、")}（必须删除）`);
  }

  // ── AI 腔 ──
  const smellHits = AI_SMELL_PHRASES.filter((p) => content.includes(p));
  score -= smellHits.length * 6;
  if (smellHits.length > 0) {
    issues.push(`AI 腔词汇：${smellHits.join("、")}`);
  }

  // ── 真人信号 ──
  const humanHits = HUMAN_SIGNALS.filter((p) => content.includes(p)).length;
  score += Math.min(humanHits, 4) * 4;
  if (humanHits === 0) issues.push("缺少口语打断/犹豫（如『等等』『说实话』）");

  const anchorHits = SYDNEY_ANCHORS.filter((p) => fullText.includes(p)).length;
  score += Math.min(anchorHits, 2) * 4;
  if (anchorHits === 0) issues.push("缺少具体地名/生活锚点");

  // ── 段落节奏：长度差异越大越像真人 ──
  const paragraphs = content.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length >= 4) {
    const lens = paragraphs.map((p) => p.length);
    const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
    const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length;
    const cv = Math.sqrt(variance) / Math.max(mean, 1); // 变异系数
    if (cv < 0.35) {
      score -= 10;
      issues.push("段落长度过于整齐（像 AI 排版）");
    } else if (cv > 0.6) {
      score += 6;
    }
  }

  // ── 小标题三连（AI 典型排版）──
  const headingLines = content.split("\n").filter((l) => /^\s*(#{1,3}\s|【.+】\s*$|\d+[.、]\s*\S{2,8}\s*$)/.test(l));
  if (headingLines.length >= 3) {
    score -= 8;
    issues.push("小标题过多，排版像报告不像帖子");
  }

  // ── 标题 ──
  const titleLen = [...title].length;
  if (titleLen < 10 || titleLen > 26) {
    score -= 5;
    issues.push(`标题长度 ${titleLen} 字，建议 13-24 字`);
  }
  if (!/\d/.test(title)) {
    issues.push("标题没有数字，钩子力偏弱");
  }

  // ── 正文长度 ──
  const contentLen = [...content].length;
  if (contentLen < 250) {
    score -= 8;
    issues.push(`正文仅 ${contentLen} 字，信息量不足`);
  } else if (contentLen > 1100) {
    score -= 6;
    issues.push(`正文 ${contentLen} 字，小红书偏长`);
  }

  // ── Hashtag ──
  if (hashtags.length < 6) issues.push(`话题标签仅 ${hashtags.length} 个，建议 8-12 个`);
  if (hashtags.length > 15) issues.push(`话题标签 ${hashtags.length} 个，过多会被判营销`);

  return {
    authenticity: Math.max(0, Math.min(100, Math.round(score))),
    complianceViolations,
    issues,
  };
}

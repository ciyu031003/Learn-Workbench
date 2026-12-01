/**
 * Web 端技能展示层。
 *
 * 技能库（taxonomy）统一存小写英文 key，直接上屏会出现 linux / git / sql 这类
 * “数据库字段感”的文案。这里只做展示转换，写库值保持原样，岗位匹配、任务标题
 * 等链路都不受影响。
 */

const SKILL_DISPLAY_NAMES: Record<string, string> = {
  html: "HTML",
  css: "CSS",
  javascript: "JavaScript",
  typescript: "TypeScript",
  react: "React",
  vue: "Vue",
  angular: "Angular",
  "node.js": "Node.js",
  nodejs: "Node.js",
  node: "Node.js",
  git: "Git",
  sql: "SQL",
  mysql: "MySQL",
  postgresql: "PostgreSQL",
  redis: "Redis",
  python: "Python",
  java: "Java",
  go: "Go",
  php: "PHP",
  docker: "Docker",
  k8s: "K8s",
  kubernetes: "Kubernetes",
  linux: "Linux",
  nginx: "Nginx",
  shell: "Shell",
  cicd: "CI/CD",
  cloud: "云服务",
  networking: "网络",
  security: "安全",
  bootstrap: "Bootstrap",
  vite: "Vite",
  spring: "Spring",
  springboot: "Spring Boot",
  kafka: "Kafka",
  excel: "Excel",
  tableau: "Tableau",
  powerbi: "Power BI",
  pytorch: "PyTorch",
  tensorflow: "TensorFlow",
  llm: "LLM",
  nlp: "NLP",
  etl: "ETL",
  spark: "Spark",
  mongodb: "MongoDB",
  postgres: "PostgreSQL",
};

const SKILL_CATEGORY_LABELS: Record<string, string> = {
  frontend: "前端",
  backend: "后端",
  data: "数据",
  ops: "运维",
  cloud: "云计算",
  network: "网络",
  security: "安全",
  soft: "通用",
  devops: "DevOps",
  mobile: "移动端",
  ai: "AI",
};

export function formatSkillName(name: string): string {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return "—";
  const mapped = SKILL_DISPLAY_NAMES[trimmed.toLowerCase()];
  if (mapped) return mapped;
  if (/^[a-z]+$/.test(trimmed)) return trimmed[0].toUpperCase() + trimmed.slice(1);
  return trimmed;
}

const SKILL_KEY_SET = new Set(Object.keys(SKILL_DISPLAY_NAMES));

/**
 * 任务标题里的技能占位（如「学习「git」：Git 与团队协作」）在生成时用原始 key，
 * 历史任务不会回写。这里只把「」内能确认是技能 key 的片段转成展示名。
 */
export function formatTaskTitle(title: string): string {
  return String(title ?? "").replace(/「([^「」]{1,40})」/g, (full, inner: string) => {
    const key = inner.trim().toLowerCase();
    return SKILL_KEY_SET.has(key) ? `「${SKILL_DISPLAY_NAMES[key]}」` : full;
  });
}

export function skillCategoryLabel(category: string | null | undefined): string {
  const key = String(category ?? "").trim().toLowerCase();
  if (!key) return "其他";
  return SKILL_CATEGORY_LABELS[key] ?? String(category);
}

export const SKILL_LEVEL_LABELS = ["未掌握", "了解", "入门", "熟练", "精通", "专家"] as const;

export function skillLevelLabel(level: number): string {
  const safe = Math.max(0, Math.min(SKILL_LEVEL_LABELS.length - 1, Math.round(level)));
  return SKILL_LEVEL_LABELS[safe];
}

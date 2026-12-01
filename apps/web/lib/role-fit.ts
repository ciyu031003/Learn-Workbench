/**
 * 目标岗位契合度：把目标岗位与岗位标题 / 职能做规范化包含匹配。
 * 去空白、转小写、中文按字面子串（不做分词）；命中记 1，未命中记 0。
 *
 * 就业雷达（批量）与岗位学习计划（单岗位）必须共用这一份规则，
 * 否则同一岗位会出现「雷达 45% / 详情 48%」两个分数。
 */
export function normalizeRoleText(value: string | null | undefined): string {
  return String(value ?? "").replace(/\s+/g, "").toLowerCase();
}

export function roleFitScore(targetRole: string, title: string, functionKey: string): number {
  const target = normalizeRoleText(targetRole);
  if (!target) return 0;
  const texts = [normalizeRoleText(title)];
  const fn = normalizeRoleText(functionKey);
  if (fn && fn !== "其他") texts.push(fn);
  return texts.some((text) => text.includes(target) || target.includes(text)) ? 1 : 0;
}

/** 岗位匹配总分（0..100）。有目标岗位时技能权重 0.6，并计入岗位契合 0.1。 */
export function scoreJobMatch(input: {
  skillScore: number;
  cityKnown: boolean;
  cityMatched: boolean;
  roleFit: number | null;
}): number {
  const cityOk = input.cityKnown ? (input.cityMatched ? 1 : 0) : 0.5;
  const skillScore = Math.max(0, Math.min(1, input.skillScore));
  const base =
    input.roleFit === null
      ? skillScore * 0.7 + 0.1 + 0.1 + cityOk * 0.1
      : skillScore * 0.6 + Math.max(0, Math.min(1, input.roleFit)) * 0.1 + 0.1 + 0.1 + cityOk * 0.1;
  return Math.round(Math.max(0, Math.min(1, base)) * 100);
}

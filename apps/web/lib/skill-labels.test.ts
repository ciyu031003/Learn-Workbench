import { describe, expect, it } from "vitest";
import { formatSkillName, formatTaskTitle, skillCategoryLabel, skillLevelLabel } from "./skill-labels";

describe("formatTaskTitle", () => {
  it("把「」内可识别的技能 key 转成显示名", () => {
    expect(formatTaskTitle("学习「git」：Git 与团队协作")).toBe("学习「Git」：Git 与团队协作");
    expect(formatTaskTitle("学习「sql」：SQL 进阶")).toBe("学习「SQL」：SQL 进阶");
  });

  it("不误伤非技能占位与已格式化的标题", () => {
    expect(formatTaskTitle("学习「Git」：Git 与团队协作")).toBe("学习「Git」：Git 与团队协作");
    expect(formatTaskTitle("复盘「计算机网络」错题")).toBe("复盘「计算机网络」错题");
    expect(formatTaskTitle("")).toBe("");
  });
});

describe("技能展示名与分类", () => {
  it("常见技术写法保持大小写", () => {
    expect(formatSkillName("linux")).toBe("Linux");
    expect(formatSkillName("typescript")).toBe("TypeScript");
    expect(formatSkillName("nodejs")).toBe("Node.js");
  });

  it("未知小写 key 首字母大写，空值显示占位符", () => {
    expect(formatSkillName("rust")).toBe("Rust");
    expect(formatSkillName("")).toBe("—");
  });

  it("分类与等级使用中文", () => {
    expect(skillCategoryLabel("frontend")).toBe("前端");
    expect(skillCategoryLabel(undefined)).toBe("其他");
    expect(skillLevelLabel(0)).toBe("未掌握");
    expect(skillLevelLabel(9)).toBe("专家");
  });
});

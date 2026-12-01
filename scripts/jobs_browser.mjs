#!/usr/bin/env node
/**
 * 招花 · 招聘信息浏览器爬虫（Node + Playwright 真实浏览器）
 *
 * 背景：2026 年各招聘站启用浏览器级 JS 风控（阿里云 WAF、火山引擎等），纯 HTTP 无法绕过。
 * 本脚本用真实 Chromium 执行 JS 过 WAF，直接解析渲染后的 DOM。
 * 实测：猎聘 / 智联 / 51job 可免登录抓取真实职位；Boss 直聘风控最严（空页），暂跳过。
 *
 * 职责：读取 job_crawler_configs（按账号合并）→ 真实浏览器抓取 → 规范化 →
 *       upsert job_postings（source+source_job_id 去重，content_hash 相同跳过 UPDATE）→ 写运行日志。
 *
 * 用法（容器内，cwd=仓库根）：
 *   node scripts/jobs_browser.mjs [--limit 60] [--timeout-min 25] [--dry-run]
 * 环境变量：
 *   PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD  数据库连接（容器内由 compose 注入）
 *   CHROMIUM_PATH   浏览器可执行文件（默认 /usr/bin/chromium，本地可指定 Chrome）
 *   PLAYWRIGHT_CORE_PATH  可选：playwright-core 安装目录（本地测试用）
 * 依赖：playwright-core（npm）、pg（npm）。容器内由 web 镜像安装；本地测试见 .local/pw-test。
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { parseSalary, parsePublished, stripHtml, contentHash } from "./lib/normalize.js";
import { CITY_MAP, CITY_NAME_PATTERN } from "./lib/cities.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const CITY_RE = new RegExp("(" + CITY_NAME_PATTERN + ")");
const CITY_BOUNDARY_RE = new RegExp("\\s(" + CITY_NAME_PATTERN + ")(?=[\\s·]|$)");

let chromium = null;
try {
  chromium = require("playwright-core").chromium;
} catch {
  const alt = process.env.PLAYWRIGHT_CORE_PATH;
  if (alt) {
    try { chromium = require(alt).chromium; } catch {}
  }
}
if (!chromium) {
  console.error("[fatal] 未找到 playwright-core，请安装（npm i playwright-core）或设置 PLAYWRIGHT_CORE_PATH");
  process.exit(1);
}
const { Pool } = require("pg");
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const DEFAULT_KEYWORDS = ["前端工程师", "网络安全", "数据分析"];
const DEFAULT_PLATFORMS = ["liepin", "zhilian", "job51"];
/** 猎聘移动站 dqs 城市码：未列出的城市走 410（全国），再按卡片城市过滤。 */
const LIEPIN_CITY_CODES = {
  "北京": "010", "上海": "020", "广州": "050020", "深圳": "050090",
  "杭州": "070020", "成都": "090020", "南京": "060020", "武汉": "170020",
};


// ---------- 工具 ----------
const enc = encodeURIComponent;
const num = (v) => (typeof v === "number" ? v : Number(v));
const hashId = (s) => createHash("md5").update(String(s), "utf8").digest("hex");


// ---------- 数据库 ----------
const pool = new Pool({
  host: process.env.PGHOST || "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || "Learn-Workbench",
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD || "",
  max: 5,
});

async function loadConfigs() {
  const { rows } = await pool.query(
    "SELECT keywords, cities, platforms, max_pages FROM job_crawler_configs WHERE enabled"
  );
  if (!rows.length) return [{ keywords: DEFAULT_KEYWORDS, cities: [], platforms: DEFAULT_PLATFORMS, max_pages: 1 }];
  return rows.map((r) => ({
    keywords: (r.keywords || []).filter(Boolean).map(String),
    cities: (r.cities || []).filter(Boolean).map(String),
    platforms: (r.platforms || []).filter((p) => DEFAULT_PLATFORMS.includes(p)),
    max_pages: Math.max(1, Number(r.max_pages) || 1),
  }));
}

async function existingKeys(platforms) {
  const { rows } = await pool.query(
    "SELECT source || '|' || source_job_id AS k FROM job_postings WHERE source = ANY($1::text[])",
    [platforms]
  );
  return new Set(rows.map((r) => r.k));
}

async function upsertRows(rows) {
  const CHUNK = 50;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const values = [];
    const params = [];
    let n = 1;
    for (const p of chunk) {
      values.push("($" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ",$" + (n++) + ")");
      params.push(p.source, p.source_job_id, p.title, p.company, p.city, p.district,
        p.salary_min, p.salary_max, p.salary_text, p.experience, p.education,
        JSON.stringify(p.tags), p.description, p.requirements, p.company_info,
        p.url, p.logo_url, p.published_at, p.content_hash, new Date().toISOString(), true);
    }
    const sql =
      "INSERT INTO job_postings (source, source_job_id, title, company, city, district, salary_min, salary_max, " +
      "salary_text, experience, education, tags, description, requirements, company_info, url, logo_url, " +
      "published_at, content_hash, fetched_at, is_active) VALUES " + values.join(",") +
      " ON CONFLICT (source, source_job_id) DO UPDATE SET title=EXCLUDED.title, company=EXCLUDED.company, " +
      "city=EXCLUDED.city, district=EXCLUDED.district, salary_min=EXCLUDED.salary_min, salary_max=EXCLUDED.salary_max, " +
      "salary_text=EXCLUDED.salary_text, experience=EXCLUDED.experience, education=EXCLUDED.education, " +
      "tags=EXCLUDED.tags, description=EXCLUDED.description, requirements=EXCLUDED.requirements, " +
      "company_info=EXCLUDED.company_info, url=EXCLUDED.url, logo_url=EXCLUDED.logo_url, " +
      "published_at=EXCLUDED.published_at, content_hash=EXCLUDED.content_hash, fetched_at=now(), is_active=true " +
      "WHERE job_postings.content_hash IS DISTINCT FROM EXCLUDED.content_hash";
    await pool.query(sql, params);
  }
}

async function createRun() {
  const { rows } = await pool.query("INSERT INTO job_crawler_runs (started_at, status) VALUES (now(), 'running') RETURNING id");
  return rows[0].id;
}
async function finishRun(id, status, platformsResult, fetched, fresh, error) {
  await pool.query(
    "UPDATE job_crawler_runs SET finished_at = now(), status = $1, platforms_result = $2, fetched_count = $3, new_count = $4, error = $5 WHERE id = $6",
    [status, JSON.stringify(platformsResult), fetched, fresh, error || null, id]
  );
}

// ---------- 站点抓取 ----------
function cleanTitle(t) {
  return String(t || "").replace(/【[^】]*】/g, "").replace(/急聘|急招|高薪|热门/g, "").replace(/\s+/g, " ").trim();
}

async function scrapeWithBrowser(ctx, site, kw, city, limit, deadline, detailLimit = 8) {
  const page = await ctx.newPage();
  let out = [];
  try {
    const url = site.buildUrl(kw, city);
    await Promise.race([
      page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 }),
      new Promise((_, rj) => setTimeout(() => rj(new Error("goto-timeout")), 25000)),
    ]);
    await page.waitForTimeout(6000);
    await page.evaluate(async () => {
      for (let i = 0; i < 8; i++) { window.scrollBy(0, 600); await new Promise((r) => setTimeout(r, 250)); }
    });
    await page.waitForTimeout(1500);
    for (const sel of site.selectors) {
      const cards = await page.$$(sel);
      if (!cards || cards.length === 0) continue;
      const scan = cards.slice(0, Math.min(cards.length, Math.max(limit * 5, 20)));
      for (const card of scan) {
        try {
          let data = await card.evaluate((root) => {
            const text = (root.innerText || "").replace(/\s+/g, " ").trim();
            const link = root.querySelector("a[href]");
            const href = link ? link.getAttribute("href") : "";
            const titleRaw = link ? (link.innerText || "").replace(/\s+/g, " ").trim() : text.slice(0, 40);
            return { text, href, titleRaw };
          });
          if (site.extract) data = await card.evaluate(site.extract);
          const item = site.parse(data, { kw, city });
          if (item && item.source_job_id && item.title) {
            const cityOk = !site.filterCity || !city || !item.city || item.city.includes(city) || city.includes(item.city);
            const keywordOk = !site.filterKeyword || !kw || String(data.titleRaw || data.text || "").includes(kw.slice(0, 2));
            if (cityOk && keywordOk) out.push(item);
          }
        } catch {}
        if (out.length >= limit) break;
      }
      if (out.length) break;
    }
    if (out.length > 0) {
      const filled = await enrichRows(ctx, site, out, deadline, detailLimit);
      if (filled > 0) console.log("[detail] %s x %s -> %d/%d 条补充了职位描述", site.name, kw, filled, Math.min(out.length, detailLimit));
    }
  } catch (e) {
    // 单个组合失败不中断
  } finally {
    await page.close().catch(() => {});
  }
  return out;
}

/**
 * 详情页补全：列表页只有卡片摘要，职位描述 / 任职要求 / 公司信息必须在详情页拿。
 * 同 context 串行打开，单页 18s 超时，失败静默跳过（不阻断整批抓取）。
 */
async function enrichRows(ctx, site, rows, deadline, detailLimit) {
  const targets = rows.slice(0, Math.max(0, detailLimit));
  let filled = 0;
  for (const row of targets) {
    if (!row.url || !/^https?:/i.test(row.url)) continue;
    if (deadline && Date.now() > deadline - 45_000) break;
    const page = await ctx.newPage().catch(() => null);
    if (!page) break;
    try {
      await page.goto(row.url, { waitUntil: "domcontentloaded", timeout: 18_000 });
      await page.waitForTimeout(site.detailWait ?? 1500);
      const detail = await page.evaluate(extractDetailInPage, site.detail || {});
      const description = stripHtml(detail.description || "").slice(0, 5000);
      const requirements = stripHtml(detail.requirements || "").slice(0, 3000);
      const companyInfo = stripHtml(detail.company || "").slice(0, 600);
      const logoUrl = String(detail.logo || "").slice(0, 500);
      if (description.length >= 20) {
        row.description = description;
        filled += 1;
      }
      if (requirements.length >= 10) row.requirements = requirements;
      if (companyInfo.length >= 10) row.company_info = companyInfo;
      if (logoUrl && !row.logo_url) row.logo_url = logoUrl;
    } catch {
      // 详情页失败保留列表摘要，不阻断
    } finally {
      await page.close().catch(() => {});
    }
    await new Promise((r) => setTimeout(r, 250 + Math.random() * 350));
  }
  return filled;
}

/** 在详情页内执行的提取器（Playwright 会序列化此函数） */
function extractDetailInPage(cfg) {
  const text = (el) => (el ? String(el.innerText || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "");
  const pick = (selectors) => {
    for (const selector of selectors || []) {
      try {
        const el = document.querySelector(selector);
        const value = text(el);
        if (value.length >= 12) return value;
      } catch {}
    }
    return "";
  };
  const body = text(document.body);
  const section = (heads, stops) => {
    let start = -1;
    let headLen = 0;
    for (const head of heads) {
      const index = body.indexOf(head);
      if (index >= 0 && (start < 0 || index < start)) {
        start = index;
        headLen = head.length;
      }
    }
    if (start < 0) return "";
    let end = body.length;
    for (const stop of stops) {
      const index = body.indexOf(stop, start + headLen + 2);
      if (index > start && index < end) end = index;
    }
    return body.slice(start + headLen, end).trim();
  };

  let description = pick(cfg.content);
  let requirements = pick(cfg.requirements);
  let company = pick(cfg.company);

  // 选择器抓到整块时，优先按标题重新切段
  const bodyDescription = section(
    ["职位描述", "岗位职责", "工作职责", "职位信息", "岗位描述"],
    ["任职要求", "任职资格", "岗位要求", "公司信息", "公司介绍", "公司简介"]
  );
  const bodyRequirements = section(
    ["任职要求", "任职资格", "岗位要求", "任职条件"],
    ["公司信息", "公司介绍", "公司简介", "工作地址", "职位福利", "福利待遇"]
  );
  const bodyCompany = section(
    ["公司信息", "公司介绍", "公司简介"],
    ["工作地址", "职位福利", "福利待遇", "工商信息"]
  );

  if (bodyDescription.length > description.length) description = bodyDescription;
  if (bodyRequirements.length > requirements.length) requirements = bodyRequirements;
  if (bodyCompany.length > company.length) company = bodyCompany;
  if (!description && body.length > 80) description = body.slice(0, 3000);

  const logoEl = document.querySelector("img[class*='logo'], .company-logo img, [class*='company'] img, .logo img");
  const logo = logoEl ? (logoEl.currentSrc || logoEl.src || "") : "";

  return {
    description: description.slice(0, 7000),
    requirements: requirements.slice(0, 4000),
    company: company.slice(0, 900),
    logo,
  };
}

// ---------- 站点定义 ----------
// 公司名：取教育关键字后第一段中文/字母/数字串（各站卡片文本模式稳定）
function companyAfter(text, eduKw) {
  const i = text.indexOf(eduKw);
  if (i < 0) return "";
  const seg = text.slice(i + eduKw.length).trim();
  const m = seg.match(/^([\u4e00-\u9fa5A-Za-z0-9（）()·]+)/);
  return m ? m[1] : "";
}
// 薪资：优先 k 区间（如 90-120k·15薪），其次 万 区间，再次单 k
function salaryTextOf(text) {
  let m = text.match(/(\d+(?:\.\d+)?)\s*k\s*[-~—至]\s*(\d+(?:\.\d+)?)\s*k[^\s【】]*/i);
  if (m) return m[0];
  // 90-120k 形式（k 只出现在第二个数）
  m = text.match(/(\d+(?:\.\d+)?)\s*[-~—至]\s*(\d+(?:\.\d+)?)\s*k[^\s【】]*/i);
  if (m) return m[0];
  m = text.match(/(\d+(?:\.\d+)?)\s*[-~—至]\s*(\d+(?:\.\d+)?)\s*万(?:\/月|\/年)?/);
  if (m) return m[0];
  m = text.match(/(\d+(?:\.\d+)?)\s*万(?:\/月|\/年)?/);
  if (m) return m[0];
  m = text.match(/(\d+(?:\.\d+)?)\s*k[^\s【】]*/i);
  if (m) return m[0];
  return "";
}

const SITES = {
  liepin: {
    name: "猎聘",
    detailWait: 2000,
    detail: {
      content: [".job-intro-container", ".job-intro-content", "[class*='job-intro']", ".job-detail-box"],
      requirements: [".job-qualifications", "[class*='qualification']", ".job-detail-box .paragraph"],
      company: [".company-info", "[class*='company-info']", ".company-intro"],
    },
    // 桌面站会被风控清成 about:blank；移动站可稳定渲染。dqs 用城市码，未知城市走全国 410 再按卡片城市过滤。
    buildUrl: (kw, city) => {
      const code = LIEPIN_CITY_CODES[city] || "410";
      return "https://m.liepin.com/zhaopin/?keyword=" + enc(kw) + "&dqs=" + code;
    },
    filterCity: true,
    filterKeyword: true,
    selectors: [".job-card"],
    extract(root) {
      const text = (root.innerText || "").replace(/\s+/g, " ").trim();
      const titleRaw = (root.querySelector("h3 span")?.innerText || "").replace(/\s+/g, " ").trim() || text.slice(0, 40);
      const salary = (root.querySelector("h3 small")?.innerText || "").replace(/\s+/g, " ").trim();
      const company = (root.querySelector(".job-card-company")?.innerText || "").replace(/\s+/g, " ").trim();
      const labels = [...root.querySelectorAll(".job-card-labels label")]
        .map((el) => (el.innerText || "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      let ext = {};
      try { ext = JSON.parse(root.getAttribute("data-tlg-ext") || "{}"); } catch {}
      return {
        text, titleRaw, salary, company, labels,
        jobId: String(ext.job_id || ""),
        jobKind: String(ext.job_kind || ""),
        ad: Boolean(root.querySelector(".adv-flag")),
      };
    },
    parse(d, ctx) {
      if (d.ad) return null;
      const t = d.text;
      const cityM = t.match(/【\s*([^【】\-]+?)\s*[-—]\s*([^【】]*?)\s*】/);
      const salary = d.salary || salaryTextOf(t);
      const sm = parseSalary(salary);
      const expM = t.match(/(经验不限|在校|应届|1年以下|\d+-\d+年|\d+年以下|\d+年以上|\d+年)/);
      const eduM = t.match(/(博士|硕士|统招本科|本科|大专|学历不限)/);
      const edu = eduM ? eduM[1] : "";
      const loc = (d.labels || [])[0] || "";
      const [locCity, locDistrict] = loc.split(/[-·]/);
      const jobId = d.jobId || (d.titleRaw ? hashId([d.titleRaw, t, "liepin"].join("|")) : "");
      // kind=1 是猎头职位 /a/<id>.shtml；kind=2 是企业职位 /job/<id+1e9>.shtml。
      const detailUrl = d.jobId
        ? (d.jobKind === "1"
            ? "https://m.liepin.com/a/" + d.jobId + ".shtml"
            : "https://m.liepin.com/job/" + (Number(d.jobId) + 1000000000) + ".shtml")
        : "https://m.liepin.com/zhaopin/?keyword=" + enc((ctx && ctx.kw) || "");
      return {
        source: "liepin",
        source_job_id: jobId,
        title: cleanTitle(d.titleRaw),
        company: d.company || (edu ? companyAfter(t, edu) : ""),
        city: cityM ? cityM[1].trim() : (locCity || ""),
        district: cityM ? cityM[2].trim() : (locDistrict || ""),
        salary_min: sm[0], salary_max: sm[1], salary_text: salary,
        experience: expM ? expM[0] : ((d.labels || [])[1] || ""),
        education: edu || ((d.labels || [])[2] || ""),
        tags: [], description: "", requirements: "", company_info: "",
        url: detailUrl,
        logo_url: "", published_at: new Date().toISOString(),
      };
    },
  },
  zhilian: {
    name: "智联招聘",
    detail: {
      content: [".describtion__detail-content", ".describtion", "[class*='describtion']", ".job-detail-content"],
      requirements: ["[class*='requirement']", ".describtion__detail-content", ".job-detail-content"],
      company: [".company-info", "[class*='company-info']", ".company__content"],
    },
    buildUrl: (kw, city) => "https://sou.zhaopin.com/?jl=" + ((CITY_MAP[city] || {}).zhilian || "489") + "&kw=" + enc(kw),
    selectors: [".job-card", "[class*='job-card']", ".joblist-box__item"],
    extract(root) {
      const text = (root.innerText || "").replace(/\s+/g, " ").trim();
      const titleNode = root.querySelector(".job-card__title-main") || root.querySelector(".job-card__title-clamp") || root.querySelector("[class*='job-card__title']") || root.querySelector(".jobinfo__name");
      const titleRaw = titleNode ? (titleNode.innerText || "").replace(/\s+/g, " ").trim() : text.slice(0, 40);
      const link = root.querySelector("a.jobinfo__name") || root.querySelector(".jobinfo__name") || root.querySelector("a[href]");
      const href = link ? link.getAttribute("href") : "";
      return { text, href, titleRaw };
    },
    parse(d, ctx) {
      const t = d.text;
      const salary = salaryTextOf(t);
      const sm = salary.includes("**") ? [null, null] : parseSalary(salary);
      const expM = t.match(/(经验不限|在校|应届|1年以下|\d+-\d+年|\d+年以下|\d+年以上|\d+年)/);
      const eduM = t.match(/(博士|硕士|统招本科|本科|大专|学历不限)/);
      const edu = eduM ? eduM[1] : "";
      const cityM = t.match(CITY_RE);
      const compM = t.match(/([\u4e00-\u9fa5A-Za-z0-9（）()]{4,}(?:公司|集团|科技|信息|网络|数据|电子|智能|有限|证券|银行))/);
      const tags = t.split(/\s+/).filter((x) => /^[A-Za-z+#.]+$/.test(x)).slice(0, 8);
      return {
        source: "zhilian",
        source_job_id: d.href.includes("jobdetail") ? ((d.href.match(/jobdetail\/([^?]+)/) || [])[1] || "") : hashId([d.titleRaw, d.text, "zhilian"].join("|")),
        title: cleanTitle(d.titleRaw),
        company: compM ? compM[1] : "",
        city: cityM ? cityM[1] : "", district: "",
        salary_min: sm[0], salary_max: sm[1], salary_text: salary || "面议",
        experience: expM ? expM[0] : "", education: edu,
        tags, description: "", requirements: "", company_info: "",
        url: (d.href && d.href.includes("jobdetail")) ? d.href : ("https://sou.zhaopin.com/?jl=" + ((CITY_MAP[ctx && ctx.city] || {}).zhilian || "489") + "&kw=" + encodeURIComponent((ctx && ctx.kw) || "")),
        logo_url: "", published_at: new Date().toISOString(),
      };
    },
  },
  job51: {
    name: "前程无忧",
    detail: {
      content: [".job-detail", ".job-desc", ".bmsg.job_msg", "[class*='job-detail']"],
      requirements: [".job-require", "[class*='job-require']", ".job-detail"],
      company: [".com_msg", ".company-info", "[class*='company-info']"],
    },
    buildUrl: (kw, city) => "https://we.51job.com/pc/search?keyword=" + enc(kw) + "&searchType=2" + (city ? "&jobArea=" + ((CITY_MAP[city] || {}).job51 || "") : ""),
    selectors: [".joblist-item", "[class*='joblist-item']", ".j_joblist .e"],
    extract(root) {
      const text = (root.innerText || "").replace(/\s+/g, " ").trim();
      const titleNode = root.querySelector(".jname") || root.querySelector("[class*='jname']");
      const titleRaw = titleNode ? (titleNode.innerText || "").replace(/\s+/g, " ").trim() : text.slice(0, 40);
      const sensorEl = root.querySelector(".joblist-item-job") || root.querySelector("[class*='joblist-item-job']");
      let jobId = "";
      try {
        const sensor = JSON.parse(sensorEl ? (sensorEl.getAttribute("sensorsdata") || "{}") : "{}");
        jobId = String(sensor.jobId || "");
      } catch {}
      const compNode = root.querySelector("a.comp .cname") || root.querySelector("a.comp") || root.querySelector(".cname");
      const company = compNode ? (compNode.innerText || "").replace(/\s+/g, " ").trim() : "";
      const href = jobId ? ("https://jobs.51job.com/all/" + jobId + ".html") : "";
      return { text, href, titleRaw, jobId, company };
    },
    parse(d) {
      const t = d.text;
      const salary = salaryTextOf(t);
      const sm = parseSalary(salary);
      const cityM = t.match(CITY_BOUNDARY_RE);
      const expM = t.match(/(经验不限|在校|应届|1年以下|\d+-\d+年|\d+年以下|\d+年以上|\d+年)/);
      const eduM = t.match(/(博士|硕士|本科|大专|学历不限)/);
      const edu = eduM ? eduM[1] : "";
      const compM = t.match(/([\u4e00-\u9fa5A-Za-z0-9（）()]{4,}(?:公司|集团|科技|信息|网络|数据|电子|智能|有限))/);
      const tags = t.split(/\s+/).filter((x) => /^[A-Za-z+#.]+$/.test(x)).slice(0, 8);
      return {
        source: "job51",
        source_job_id: d.jobId || (d.href.match(/all\/(\d+)\.html/) || d.href.match(/job\/(\d+)/) || d.href.match(/(\d{8,})/) || [])[1] || "",
        title: cleanTitle(d.titleRaw),
        company: d.company || (compM ? compM[1] : ""),
        city: cityM ? cityM[1] : "", district: "",
        salary_min: sm[0], salary_max: sm[1], salary_text: salary || "面议",
        experience: expM ? expM[0] : "", education: edu,
        tags, description: "", requirements: "", company_info: "",
        url: d.href.startsWith("http") ? d.href : "https://we.51job.com" + d.href,
        logo_url: "", published_at: new Date().toISOString(),
      };
    },
  },
};

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const fsmod = require("node:fs");
  const candidates = ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"];
  return candidates.find((p) => fsmod.existsSync(p)) || null;
}

// ---------- 登录态 / 代理 ----------
function resolveStorageState(explicit) {
  const fsmod = require("node:fs");
  const cands = [];
  if (explicit) cands.push(explicit);
  if (process.env.JOBS_STORAGE_STATE) cands.push(process.env.JOBS_STORAGE_STATE);
  // 不默认读取 config/job-hosts/storageState.json：旧 Cookie 会把 51job 带到登录页，
  // 也会让猎聘直接清空成 about:blank。需要登录态时用 --storage-state 显式指定。
  return cands.find((p) => p && fsmod.existsSync(p)) || null;
}

// ---------- 主流程 ----------
async function main() {
  const args = process.argv.slice(2);
  const flag = (name, d) => { const i = args.indexOf(name); return i >= 0 ? (args[i + 1] ?? d) : d; };
  const has = (name) => args.includes(name);
  const LIMIT = Number(flag("--limit", 60));
  const TIMEOUT_MIN = Number(flag("--timeout-min", 25));
  const DRY = has("--dry-run");
  const DETAIL_LIMIT = Math.max(0, Number(flag("--detail-limit", 8)) || 0);
  const PROXY = flag("--proxy", "") || process.env.JOBS_PROXY || "";
  const storageStateFile = resolveStorageState(flag("--storage-state", ""));
  if (storageStateFile) console.log("[info] 复用登录态 Cookie：%s", storageStateFile);
  if (PROXY) console.log("[info] 使用代理：%s", PROXY);

  const started = Date.now();
  const deadline = Date.now() + TIMEOUT_MIN * 60000;
  const runId = DRY ? null : await createRun();

  try {
    const configs = await loadConfigs();
    const combos = new Set();
    const platforms = new Set();
    for (const c of configs) {
      for (const p of (c.platforms || [])) {
        platforms.add(p);
        for (const kw of (c.keywords || [])) {
          for (const city of (c.cities || [""])) combos.add(JSON.stringify([p, kw, city]));
        }
      }
    }
    let combosList = [...combos].map((s) => JSON.parse(s));
    const onlyPlatforms = flag("--platforms", "").split(",").map((x) => x.trim()).filter(Boolean);
    console.log("[info] 平台过滤：%s", onlyPlatforms.join(",") || "全部");
    if (onlyPlatforms.length) combosList = combosList.filter(([p]) => onlyPlatforms.includes(p));
    if (!combosList.length) {
      const fallbackPlatforms = onlyPlatforms.length ? DEFAULT_PLATFORMS.filter((p) => onlyPlatforms.includes(p)) : DEFAULT_PLATFORMS;
      for (const p of fallbackPlatforms) for (const kw of DEFAULT_KEYWORDS) combosList.push([p, kw, ""]);
    }
    console.log("[info] 浏览器爬虫：组合 %d 个，平台 %s，limit=%d", combosList.length, [...platforms].join(","), LIMIT);

    const chrome = chromiumPath();
    if (!chrome) throw new Error("未找到 Chromium 可执行文件（设置 CHROMIUM_PATH）");
    const browser = await chromium.launch({
      executablePath: chrome, headless: true,
      proxy: PROXY ? { server: PROXY } : undefined,
      args: ["--disable-blink-features=AutomationControlled", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
    const ctx = await browser.newContext({
      userAgent: UA, locale: "zh-CN", viewport: { width: 1440, height: 1600 },
      storageState: storageStateFile || undefined,
    });
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
      try { window.chrome = window.chrome || { runtime: {} }; } catch {}
    });

    const allRows = [];
    const platformResult = {};
    const errors = [];
    for (const [src, kw, city] of combosList) {
      const site = SITES[src];
      if (!site) continue;
      if (Date.now() > deadline) { errors.push(src + ":" + kw + " 跳过（超时）"); break; }
      const rows = await scrapeWithBrowser(ctx, site, kw, city, Math.min(LIMIT, 50), deadline, DETAIL_LIMIT);
      console.log("[ok] %s x %s x %s -> %d 条", site.name, kw, city || "全国", rows.length);
      allRows.push(...rows);
      platformResult[src] = (platformResult[src] || 0) + rows.length;
      await new Promise((r) => setTimeout(r, 1200 + Math.random() * 800));
    }
    await browser.close().catch(() => {});

    const normalized = allRows.map((r) => {
      const p = {
        ...r,
        title: String(r.title || "").slice(0, 120),
        company: String(r.company || "").slice(0, 120),
        city: String(r.city || "").slice(0, 40),
        district: String(r.district || "").slice(0, 60),
        salary_text: String(r.salary_text || "").slice(0, 60),
        experience: String(r.experience || "").slice(0, 30),
        education: String(r.education || "").slice(0, 30),
        tags: (r.tags || []).map((x) => String(x).slice(0, 40)).slice(0, 10),
        description: stripHtml(r.description || "").slice(0, 5000),
        requirements: stripHtml(r.requirements || "").slice(0, 3000),
        company_info: stripHtml(r.company_info || "").slice(0, 500),
        url: String(r.url || "").slice(0, 500),
        logo_url: String(r.logo_url || "").slice(0, 500),
        published_at: parsePublished(r.published_at),
      };
      p.content_hash = contentHash(p);
      return p;
    });
    const dedup = new Map();
    for (const p of normalized) dedup.set(p.source + "|" + p.source_job_id, p);
    const rows = [...dedup.values()];

    if (DRY) {
      console.log("[dry-run] 共 %d 行（不写库）", rows.length);
      for (const r of rows.slice(0, 5)) {
        console.log("  -", r.source, r.title, r.company, r.city, r.salary_text, r.url.slice(0, 70));
      }
    } else {
      const sources = [...new Set(rows.map((r) => r.source))];
      const existing = await existingKeys(sources);
      const fresh = rows.filter((r) => !existing.has(r.source + "|" + r.source_job_id)).length;
      await upsertRows(rows);
      // 清掉市场分析缓存（market_stats 60s TTL，避免爬虫后读到旧数据）
      await pool.query("DELETE FROM market_stats WHERE key = 'full'").catch(() => {});
      const status = rows.length === 0 ? "partial" : "success";
      await finishRun(runId, status, platformResult, rows.length, fresh, errors.length ? errors.slice(0, 5).join("；") : null);
      console.log("[done] status=%s fetched=%d new=%d 用时=%ss platforms=%s",
        status, rows.length, fresh, ((Date.now() - started) / 1000).toFixed(1), JSON.stringify(platformResult));
    }
  } catch (e) {
    console.error("[error]", e && e.message);
    if (runId) await finishRun(runId, "failed", {}, 0, 0, String((e && e.message) || e));
    process.exit(1);
  } finally {
    await pool.end().catch(() => {});
  }
}

main();

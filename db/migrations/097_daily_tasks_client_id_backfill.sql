-- 097: 修复直接通过 POST /api/tasks 创建后 client_id 为空的任务。
--
-- 背景：005 只回填了当时已存在的行；之后 web/mobile 的 POST /api/tasks 没有写
-- client_id，增量同步拉取时会用 "srv-<id>" 作为实体 ID，下一次 UPDATE 再按
-- client_id 冲突插入，导致同一条任务在云端出现两份。
--
-- 这里给仍然为空的历史行补上稳定 ID；若同作用域已存在同值（异常重复数据），
-- 跳过该行，避免唯一索引 uq_daily_tasks_client 直接让迁移失败。

UPDATE daily_tasks d
SET client_id = 'srv-' || d.id
WHERE (d.client_id IS NULL OR d.client_id = '')
  AND NOT EXISTS (
    SELECT 1 FROM daily_tasks x
    WHERE x.user_id IS NOT DISTINCT FROM d.user_id
      AND x.client_id = 'srv-' || d.id
  );

-- 098: 给习惯补齐 client_id，让习惯打卡可以走离线同步队列。
--
-- habits POST 早已接受 clientId，但历史移动端没有传，导致部分行 client_id 为空；
-- 同步服务只同步「习惯带 client_id」的 habit_logs，这些习惯的打卡会永远不同步。
-- 同作用域若已存在 'srv-<id>'，跳过，避免 uq_habits_client 冲突。

UPDATE habits h
SET client_id = 'srv-' || h.id
WHERE (h.client_id IS NULL OR h.client_id = '')
  AND NOT EXISTS (
    SELECT 1 FROM habits x
    WHERE x.user_id IS NOT DISTINCT FROM h.user_id
      AND x.client_id = 'srv-' || h.id
  );

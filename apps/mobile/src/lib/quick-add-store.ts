import { useSyncExternalStore } from "react";

/**
 * 全局「快捷添加」开合状态。
 *
 * 为什么不用 RN Modal：Android 15 + Fabric 下，从底栏内部挂 Modal 偶尔会生成一个
 * 不参与绘制的宿主窗口（无障碍树里能读到按钮，但画面完全透明、点击也落不到）。
 * 把弹层提升到根布局、用普通绝对定位覆盖层渲染，是当前 RN 版本最稳的方案。
 */
let open = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function openQuickAdd() {
  open = true;
  emit();
}

export function closeQuickAdd() {
  open = false;
  emit();
}

export function useQuickAddOpen() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open,
    () => open,
  );
}

import { useAppStore } from "@/store/app-store";

/**
 * 等 zustand persist 把 AsyncStorage 里的业务快照恢复完（最多等 1.5s）。
 *
 * 冷启动时页面往往比恢复更早跑完首次请求，此时直接读 store 会拿到空数组，
 * 看起来就像「数据全没了」。等待有上限，恢复异常也不会把首屏卡住。
 */
export function waitForStoreHydration(timeoutMs = 1500): Promise<void> {
  if (useAppStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsub: (() => void) | undefined;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      unsub?.();
      resolve();
    };
    unsub = useAppStore.persist.onFinishHydration(finish);
    timer = setTimeout(finish, timeoutMs);
  });
}

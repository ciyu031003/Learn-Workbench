export default function LearningInsightsLoading() {
  return (
    <div className="ws-page" aria-busy="true" aria-label="学习洞察加载中">
      <div className="ws-masthead">
        <div className="h-3 w-36 animate-pulse rounded-full bg-muted" />
        <div className="mt-6 h-12 w-[70%] animate-pulse rounded-xl bg-muted" />
        <div className="mt-4 h-4 w-[55%] animate-pulse rounded-full bg-muted" />
        <div className="ws-metric-row mt-8">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="ws-metric">
              <div className="h-2.5 w-20 animate-pulse rounded-full bg-muted" />
              <div className="mt-3 h-8 w-24 animate-pulse rounded-lg bg-muted" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel h-[360px] animate-pulse xl:col-span-8" />
        <div className="ws-panel h-[360px] animate-pulse xl:col-span-4" />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel h-[300px] animate-pulse xl:col-span-7" />
        <div className="ws-panel h-[300px] animate-pulse xl:col-span-5" />
      </div>
    </div>
  );
}

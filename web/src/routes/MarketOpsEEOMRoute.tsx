import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { X } from "lucide-react";
import { api } from "../api/client";
import { useTenant } from "../auth/session";
import { MarketOpsWatchlistSelector } from "../components/MarketOpsWatchlistContext";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import {
  EEOMAssessmentGuide,
  EEOMSelectedSignals,
} from "../components/EEOMAssessmentDetails";
import { AssetDetailDrawer } from "./MarketOpsAssetsRoute";
import { useMarketOpsAssets } from "../api/queries";
export function MarketOpsEEOMRoute() {
  const tenantId = useTenant();
  const assetsQ = useMarketOpsAssets({ tenant_id: tenantId, universe_group: "all_active", active_only: true, limit: 1000 });
  const q = useQuery({
    queryKey: ["marketops-eeom", tenantId],
    queryFn: () => api.getMarketOpsEEOM(tenantId),
    staleTime: 60_000,
  });
  const rows = ((q.data?.results ?? []) as any[])
    .slice()
    .sort(
      (a, b) =>
        String(a.earnings_date).localeCompare(String(b.earnings_date)) ||
        String(a.ticker).localeCompare(String(b.ticker)),
    );
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const selectedRow = rows.find((row) => row.result_id === selected) ?? null;
  const historyQ = useQuery({
    queryKey: ["marketops-eeom-history", tenantId, selectedRow?.ticker],
    queryFn: () =>
      api.getMarketOpsEEOM(tenantId, {
        symbol: selectedRow?.ticker,
        includeHistory: true,
      }),
    enabled: Boolean(selectedRow?.ticker),
    staleTime: 60_000,
  });
  const historyRows = ((historyQ.data?.results ?? []) as any[])
    .slice()
    .sort(
      (a, b) =>
        String(b.trade_date).localeCompare(String(a.trade_date)) ||
        String(a.earnings_date).localeCompare(String(b.earnings_date)),
    );
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-semibold">
          Earnings Opportunity Intelligence
        </h1>
        <p className="text-xs text-gray-500">
          Earnings Opportunity Intelligence (EEOM): deterministic pre-earnings
          setup quality from persisted MarketOps evidence. It is not an earnings
          forecast, price target, or recommendation.
        </p>
      </div>
      <MarketOpsWatchlistSelector />
      <div className="rounded border border-brand-100 bg-brand-50 p-3 text-xs text-brand-800">
        Earnings Opportunity Intelligence (EEOM) scores setup quality from technical, options, Risk/Reward,
        Value Intelligence and Distressed Opportunity Intelligence, earnings materiality. Unavailable inputs are
        shown and reweighted; posture describes evidence balance separately.
      </div>
      <EEOMAssessmentGuide />
      {q.isLoading ? (
        <LoadingState label="Loading earnings opportunities..." />
      ) : q.isError ? (
        <ErrorState error={q.error} />
      ) : !rows.length ? (
        <EmptyState message="No point-in-time-known earnings events have eligible Earnings Opportunity Intelligence evidence in the next 30 days." />
      ) : (
        <div data-testid="marketops-eeom-current-table" className="overflow-x-auto rounded border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2">Asset</th>
                <th className="px-3 py-2">Earnings</th>
                <th className="px-3 py-2">Setup quality</th>
                <th className="px-3 py-2">Posture</th>
                <th className="px-3 py-2">Assessment</th>
                <th className="px-3 py-2">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((x) => (
                  <tr
                    data-testid={`marketops-eeom-row-${x.ticker}`}
                    onClick={() =>
                      setSelected(selected === x.result_id ? null : x.result_id)
                    }
                    className={
                      selected === x.result_id
                        ? "cursor-pointer bg-brand-50"
                        : "cursor-pointer hover:bg-gray-50"
                    }
                  >
                    <td className="px-3 py-2 font-mono text-xs font-semibold">
                      <button type="button" onClick={(event) => { event.stopPropagation(); setSelectedTicker(selectedTicker === x.ticker ? null : x.ticker); }} className="text-brand-700 underline">
                        {x.ticker}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {x.earnings_date}
                      {x.event?.days_to_event != null ? (
                        <div className="text-[11px] text-gray-500">
                          {x.event.days_to_event} days
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      {Number(x.score).toFixed(1)} / 10
                    </td>
                    <td className="px-3 py-2 text-xs capitalize">
                      {String(x.posture).replace("_", " ")}
                    </td>
                    <td className="px-3 py-2 text-xs capitalize">
                      {String(x.classification).replace(/_/g, " ")}
                    </td>
                    <td className="px-3 py-2 text-xs capitalize">
                      {String(x.evidence_quality)}
                    </td>
                  </tr>
                
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selectedRow ? <EEOMDetailDrawer row={selectedRow} historyRows={historyRows} loading={historyQ.isFetching} error={historyQ.isError ? historyQ.error : null} onClose={() => setSelected(null)} /> : null}
      {selectedTicker ? (() => { const asset = (assetsQ.data?.assets ?? []).find((item) => item.ticker.toUpperCase() === selectedTicker.toUpperCase()); return asset ? <AssetDetailDrawer asset={asset} tenantId={tenantId} onClose={() => setSelectedTicker(null)} /> : null; })() : null}
    </div>
  );
}

function EEOMDetailDrawer({ row, historyRows, loading, error, onClose }: { row: any; historyRows: any[]; loading: boolean; error: unknown; onClose: () => void }) {
  return <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30" role="presentation" onClick={onClose}>
    <aside role="dialog" aria-modal="true" aria-label={`EEOM detail ${row.ticker}`} className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.25)] dark:border-slate-700 dark:bg-slate-950" onClick={(event) => event.stopPropagation()}>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur dark:border-slate-700 dark:bg-slate-950/95"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Earnings Opportunity Intelligence</p><h2 className="mt-1 text-lg font-semibold text-slate-950 dark:text-slate-50">{row.ticker}</h2><p className="mt-0.5 text-xs text-slate-500">Persisted earnings setup evidence and evolution</p></div><button type="button" onClick={onClose} aria-label="Close EEOM detail" title="Close EEOM detail" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"><X size={15} /> Close</button></div>
      <div className="space-y-3 p-5"><div className="rounded border border-brand-200 bg-brand-50 p-3 dark:border-brand-800 dark:bg-brand-950/30"><div className="flex flex-wrap items-center gap-3"><span className="font-mono text-base font-semibold">{row.ticker}</span><span className="font-semibold">{Number(row.score).toFixed(1)} / 10</span><span className="capitalize text-xs">{String(row.posture).replace(/_/g, " ")}</span><span className="capitalize text-xs">{String(row.classification).replace(/_/g, " ")}</span></div><div className="mt-2 text-xs text-gray-700 dark:text-gray-300">Earnings {row.earnings_date} · evidence {row.evidence_quality}</div></div><EEOMSelectedSignals row={row} /><EEOMEvolutionHistory rows={historyRows} loading={loading} error={error} /></div>
    </aside>
  </div>;
}

function EEOMEvolutionHistory({
  rows,
  loading,
  error,
}: {
  rows: any[];
  loading: boolean;
  error: unknown;
}) {
  const hasRows = rows.length > 0;
  return (
    <div data-testid="marketops-eeom-evolution-history" className="rounded border border-gray-200 bg-white p-3 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Earnings setup evolution
          </h3>
          <p className="text-[11px] text-gray-600 dark:text-gray-300">
            Historical point-in-time EEOM rows are preserved here. The main table remains current-only to avoid conflicting default signals.
          </p>
        </div>
        <span className="rounded-full bg-gray-100 px-2 py-1 text-[11px] font-medium text-gray-700 dark:bg-slate-800 dark:text-gray-200">
          {loading ? "Loading history" : `${rows.length} historical rows`}
        </span>
      </div>
      {error ? (
        <p className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          Could not load EEOM evolution history.
        </p>
      ) : !hasRows && !loading ? (
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          No historical EEOM rows are available for this asset in the current earnings window.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-left dark:divide-slate-700">
            <thead className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
              <tr>
                <th className="py-2 pr-3">Trade date</th>
                <th className="px-3 py-2">Earnings</th>
                <th className="px-3 py-2">Posture</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
              {rows.slice(0, 10).map((row) => (
                <tr key={row.result_id}>
                  <td className="py-2 pr-3 font-mono text-[11px] text-gray-700 dark:text-gray-200">
                    {row.trade_date}
                  </td>
                  <td className="px-3 py-2 text-gray-700 dark:text-gray-200">
                    {row.earnings_date}
                  </td>
                  <td className="px-3 py-2 capitalize text-gray-700 dark:text-gray-200">
                    {String(row.posture || "unknown").replace(/_/g, " ")}
                  </td>
                  <td className="px-3 py-2 font-semibold text-gray-900 dark:text-gray-100">
                    {Number(row.score || 0).toFixed(1)} / 10
                  </td>
                  <td className="px-3 py-2 capitalize text-gray-700 dark:text-gray-200">
                    {String(row.evidence_quality || "unknown")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useTenant } from '../auth/session';
import { LoadingState, ErrorState, EmptyState } from '../components/States';
import { MarketOpsWatchlistSelector } from '../components/MarketOpsWatchlistContext';
import { useMarketOpsAssets, useMarketOpsRiskRewardSummaries } from '../api/queries';

type Lane = 'strategic_distress' | 'valuation_stretch';
type ValuationRow = Awaited<ReturnType<typeof api.getMarketOpsValuation>>['results'][number];
type ErocRow = Awaited<ReturnType<typeof api.getMarketOpsEROC>>['results'][number];

const DISTRESS_DOSM_MAX = 5;
const STRETCH_PREMIUM_MIN = 0.2;
const MIN_EVIDENCE_FAMILIES = 2;
const asNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const pct = (value: number | undefined) => value == null ? '—' : `${(value * 100).toFixed(1)}%`;
const label = (value: string) => value.replace(/_/g, ' ');

function latestByTicker<T extends { ticker: string; trade_date?: string }>(rows: T[]): Map<string, T> {
  return new Map<string, T>(rows.slice().sort((a, b) => String(a.trade_date ?? '').localeCompare(String(b.trade_date ?? ''))).map(row => [row.ticker, row] as [string, T]));
}

function buildRows(valuations: ValuationRow[], eroc: ErocRow[], riskReward: Awaited<ReturnType<typeof api.getMarketOpsRiskRewardSummaries>>['summaries'], symbols: Set<string>, lane: Lane): any[] {
  const latestValuation = latestByTicker(valuations);
  const latestEroc = latestByTicker(eroc);
  const latestRisk = latestByTicker(riskReward as Array<{ ticker: string; trade_date?: string }>);
  return [...symbols].map(ticker => {
    const valuation: any = latestValuation.get(ticker);
    const erocRow: any = latestEroc.get(ticker);
    const risk: any = latestRisk.get(ticker);
    const dosm = asNumber(valuation?.dosm?.score);
    const vc = asNumber(valuation?.vc?.score);
    const fairValue = asNumber(valuation?.dosm?.fair_value) ?? asNumber(valuation?.vc?.fair_value);
    const raw = valuation?.dosm?.trace?.raw_metrics ?? valuation?.vc?.trace?.raw_metrics ?? {};
    const price = asNumber(raw.price);
    const premium = price != null && fairValue != null && fairValue > 0 ? price / fairValue - 1 : undefined;
    const fairValueGap = price != null && fairValue != null && price > 0 ? fairValue / price - 1 : undefined;
    const trace = erocRow?.trace ?? {};
    const regime = String(trace.regime ?? '');
    const technical = regime === 'fading_drift' || regime === 'climactic_extension' || Boolean(trace.reversal_candidate);
    const bearish = String(risk?.direction ?? '').toUpperCase() === 'BEARISH' || trace.direction === 'BEARISH';
    const financial = valuation?.dosm?.trace?.component_scores ?? {};
    const balanceSheet = asNumber(financial.balance_sheet_score) ?? asNumber(financial.financial_resilience_score);
    const families = [valuation ? 'valuation and annual financials' : undefined, erocRow && technical ? 'EROC technical regime' : undefined, risk ? 'Risk/Reward breadth' : undefined].filter(Boolean) as string[];
    const distressEligible = dosm != null && dosm <= DISTRESS_DOSM_MAX && families.length >= MIN_EVIDENCE_FAMILIES;
    const stretchEligible = premium != null && premium >= STRETCH_PREMIUM_MIN && bearish && families.length >= MIN_EVIDENCE_FAMILIES;
    if (lane === 'strategic_distress' && !distressEligible) return null;
    if (lane === 'valuation_stretch' && !stretchEligible) return null;
    const score = lane === 'strategic_distress'
      ? Math.max(0, Math.min(100, (10 - (dosm ?? 10)) * 7 + (technical ? 18 : 0) + (bearish ? 10 : 0) + Math.max(0, balanceSheet ?? 0) * 2))
      : Math.max(0, Math.min(100, Math.min(50, (premium ?? 0) * 100) + (technical ? 22 : 0) + (bearish ? 18 : 0)));
    const confidence = Math.min(100, families.length * 25 + (valuation?.confidence ?? 0) * 0.25);
    const strategicRiskReward = fairValueGap == null
      ? { label: 'Unresolved', tone: 'text-gray-600 dark:text-gray-400', detail: 'Fair value and canonical price are not both available.' }
      : fairValueGap >= 0.25
        ? { label: 'Recovery upside', tone: 'text-emerald-700 dark:text-emerald-300', detail: `Modeled fair value is ${pct(fairValueGap)} above the canonical price.` }
        : fairValueGap <= -0.2
          ? { label: 'Downside risk', tone: 'text-red-700 dark:text-red-300', detail: `Modeled fair value is ${pct(Math.abs(fairValueGap))} below the canonical price.` }
          : { label: 'Balanced / unconfirmed', tone: 'text-amber-700 dark:text-amber-300', detail: `Modeled fair value gap is ${pct(fairValueGap)}; strategic asymmetry is not established.` };
    return { ticker, score, confidence, valuation, eroc: erocRow, risk, families, premium, balanceSheet, regime, lane, strategicRiskReward };
  }).filter(Boolean).sort((a: any, b: any) => (b.score - a.score));
}

export function MarketOpsNextBestOpportunitiesRoute() {
  const tenantId = useTenant();
  const [symbolsInput, setSymbolsInput] = useState('');
  const [lane, setLane] = useState<Lane>('strategic_distress');
  const [tickerFilter, setTickerFilter] = useState('');
  const [minimumScore, setMinimumScore] = useState('');
  const assets = useMarketOpsAssets({ tenant_id: tenantId, universe_group: 'all_active', active_only: true, limit: 1000 });
  const tenantSymbols = useMemo(() => new Set((assets.data?.assets ?? []).map(asset => asset.ticker.trim().toUpperCase()).filter(Boolean)), [assets.data]);
  const symbols = useMemo(() => symbolsInput.trim() ? new Set(symbolsInput.split(',').map(value => value.trim().toUpperCase()).filter(Boolean)) : tenantSymbols, [symbolsInput, tenantSymbols]);
  const valuation = useQuery({ queryKey: ['marketops-next-best-valuation', tenantId], queryFn: () => api.getMarketOpsValuation(tenantId, true), staleTime: 5 * 60_000, refetchOnMount: 'always' });
  const eroc = useQuery({ queryKey: ['marketops-next-best-eroc', tenantId], queryFn: () => api.getMarketOpsEROC(tenantId), staleTime: 5 * 60_000, refetchOnMount: 'always' });
  const riskReward = useMarketOpsRiskRewardSummaries(tenantId, 'all_active');
  const rows = useMemo(() => buildRows(valuation.data?.results ?? [], eroc.data?.results ?? [], riskReward.data?.summaries ?? [], symbols, lane), [valuation.data, eroc.data, riskReward.data, symbols, lane]);
  const displayRows = useMemo(() => rows.filter(row => (!tickerFilter || row.ticker.includes(tickerFilter.trim().toUpperCase())) && (!minimumScore || row.score >= Number(minimumScore))), [rows, tickerFilter, minimumScore]);
  const loading = valuation.isLoading || eroc.isLoading || riskReward.isLoading;
  const error = valuation.error || eroc.error || riskReward.error;
  return <div className="space-y-3 text-gray-900 dark:text-gray-100">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h1 className="text-lg font-semibold">Next Best Opportunities</h1><p className="max-w-3xl text-xs text-gray-500 dark:text-gray-400">Research-only identification of durable strategic distress and valuation stretch. This is a prioritization lens, not a signal, recommendation, or trade instruction.</p></div><MarketOpsWatchlistSelector /></div>
    <section className="rounded border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800"><div className="flex flex-wrap items-end gap-3"><label className="text-xs font-medium text-gray-700 dark:text-gray-300">Asset override (optional)<input value={symbolsInput} onChange={event => setSymbolsInput(event.target.value)} placeholder={assets.isLoading ? 'Loading tenant default…' : 'Default tenant asset universe'} className="mt-1 block w-64 rounded border border-gray-300 bg-white px-2 py-1.5 font-mono text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" aria-label="Asset override" /></label><label className="text-xs font-medium text-gray-700 dark:text-gray-300">Research lane<select value={lane} onChange={event => setLane(event.target.value as Lane)} className="mt-1 block rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100"><option value="strategic_distress">Strategic Distress</option><option value="valuation_stretch">Valuation Stretch</option></select></label><span className="pb-1 text-xs text-gray-500 dark:text-gray-400">{symbols.size} tenant assets · {rows.length} evidence-qualified</span></div><p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">Defaults to the tenant’s active asset universe. Enter comma-separated tickers only when narrowing the research cohort. Requires at least two independent evidence families; missing or stale data is shown as insufficient evidence, never treated as zero.</p></section>
    {loading ? <LoadingState label="Loading research evidence..." /> : error ? <ErrorState error={error} /> : !rows.length ? <EmptyState message="No evidence-qualified opportunities in this tenant cohort yet. Broaden the asset list or wait for the next complete valuation, EROC, and Risk/Reward observations." /> : <div className="overflow-x-auto rounded border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"><table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800"><thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400"><tr><th className="px-3 py-2">Asset<div><input value={tickerFilter} onChange={event => setTickerFilter(event.target.value)} placeholder="Filter ticker" className="mt-1 w-28 rounded border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" aria-label="Filter opportunities by ticker" /></div></th><th className="px-3 py-2">Research priority<div><input value={minimumScore} onChange={event => setMinimumScore(event.target.value)} type="number" min="0" max="100" placeholder="Min score" className="mt-1 w-20 rounded border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" aria-label="Minimum opportunity score" /></div></th><th className="px-3 py-2">Strategic Risk/Reward</th><th className="px-3 py-2">Why it qualifies</th><th className="px-3 py-2">Evidence families</th><th className="px-3 py-2">Freshness</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-800">{displayRows.map((row: any) => <tr key={row.ticker} className="hover:bg-gray-50 dark:hover:bg-gray-800/70"><td className="px-3 py-3"><Link to="/marketops/state" search={{ symbol: row.ticker }} className="font-mono font-semibold text-brand-700 underline dark:text-brand-200">{row.ticker}</Link><div className="text-[11px] text-gray-500 dark:text-gray-400">{row.lane === 'strategic_distress' ? 'Strategic distress' : 'Valuation stretch'}</div></td><td className="px-3 py-3"><div className="font-semibold">{row.score.toFixed(0)} / 100</div><div className="text-xs text-gray-500 dark:text-gray-400">evidence confidence {row.confidence.toFixed(0)}%</div></td><td className="px-3 py-3"><div className={`text-xs font-semibold ${row.strategicRiskReward.tone}`}>{row.strategicRiskReward.label}</div><div className="mt-1 max-w-xs text-[11px] text-gray-500 dark:text-gray-400">{row.strategicRiskReward.detail}</div></td><td className="max-w-sm px-3 py-3 text-xs text-gray-700 dark:text-gray-300">{row.lane === 'strategic_distress' ? <>DOSM {row.valuation?.dosm?.score?.toFixed(1) ?? '—'} with {row.regime ? label(row.regime) : 'persistent weakness'}; balance-sheet resilience {row.balanceSheet == null ? 'not available' : `${row.balanceSheet.toFixed(1)} / 10`}.</> : <>Estimated fair-value stretch {pct(row.premium)} with {row.regime ? label(row.regime) : 'technical weakness'} and {row.risk?.direction?.toLowerCase() ?? 'directional'} breadth.</>}</td><td className="px-3 py-3 text-xs text-gray-600 dark:text-gray-400">{row.families.map((family: string) => <div key={family}>✓ {family}</div>)}</td><td className="px-3 py-3 text-xs text-gray-600 dark:text-gray-400">Valuation {row.valuation?.trade_date ?? '—'}<br />EROC {row.eroc?.trade_date ?? '—'}<br />Risk/Reward {row.risk?.trade_date ?? '—'}</td></tr>)}</tbody></table><div className="border-t border-gray-200 px-3 py-2 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">Showing {displayRows.length} of {rows.length} evidence-qualified assets.</div></div>}
  </div>;
}

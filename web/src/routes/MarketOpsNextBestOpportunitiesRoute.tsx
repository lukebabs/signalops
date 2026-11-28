import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useTenant } from '../auth/session';
import { LoadingState, ErrorState, EmptyState } from '../components/States';
import { MarketOpsWatchlistSelector } from '../components/MarketOpsWatchlistContext';
import { useMarketOpsAssetQuotes, useMarketOpsAssets, useMarketOpsRiskRewardSummaries } from '../api/queries';
import { AssetDetailDrawer } from './MarketOpsAssetsRoute';

type Lane = 'all' | 'strategic_distress' | 'valuation_stretch';
type SortKey = 'ticker' | 'score' | 'risk' | 'freshness';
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

function NextBestOpportunityDrawer({ row, onClose }: { row: any; onClose: () => void }) {
  return <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30" role="presentation" onClick={onClose}><aside role="dialog" aria-modal="true" aria-label={`Opportunity detail ${row.ticker}`} className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.25)] dark:border-slate-700 dark:bg-slate-950" onClick={event => event.stopPropagation()}><div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur dark:border-slate-700 dark:bg-slate-950/95"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Opportunity detail</p><h2 className="mt-1 text-lg font-semibold text-slate-950 dark:text-slate-50">{row.ticker}</h2><p className="mt-0.5 text-xs text-slate-500">Research-only strategic evidence</p></div><button type="button" onClick={onClose} aria-label="Close opportunity detail" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">Close</button></div><div className="space-y-3 p-5"><div className="rounded border border-brand-200 bg-brand-50 p-3 dark:border-brand-800 dark:bg-brand-950/30"><div className={`text-sm font-semibold ${row.strategicRiskReward.tone}`}>Strategic Risk/Reward: {row.strategicRiskReward.label}</div><p className="mt-1 text-xs text-gray-700 dark:text-gray-300">{row.strategicRiskReward.detail}</p></div><div className="grid gap-3 sm:grid-cols-2"><div className="rounded border border-gray-200 p-3 dark:border-gray-700"><div className="text-xs font-semibold uppercase text-gray-500">Priority</div><div className="mt-1 text-lg font-semibold">{row.score.toFixed(0)} / 100</div><div className="text-xs text-gray-500">Evidence confidence {row.confidence.toFixed(0)}%</div></div><div className="rounded border border-gray-200 p-3 dark:border-gray-700"><div className="text-xs font-semibold uppercase text-gray-500">Lane</div><div className="mt-1 text-sm font-semibold">{row.lane === 'strategic_distress' ? 'Strategic Distress' : 'Valuation Stretch'}</div><div className="text-xs text-gray-500">Two-family minimum applied</div></div></div><div className="rounded border border-gray-200 p-3 text-xs dark:border-gray-700"><div className="font-semibold">Evidence used</div>{row.families.map((family: string) => <div key={family} className="mt-1">✓ {family}</div>)}<div className="mt-2 text-gray-500">Valuation {row.valuation?.trade_date ?? '—'} · EROC {row.eroc?.trade_date ?? '—'} · Risk/Reward {row.risk?.trade_date ?? '—'}</div></div><div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">This is a research prioritization artifact. It does not create a signal, recommendation, alert, or trade instruction.</div></div></aside></div>;
}

function buildRows(valuations: ValuationRow[], eroc: ErocRow[], riskReward: Awaited<ReturnType<typeof api.getMarketOpsRiskRewardSummaries>>['summaries'], quotes: Awaited<ReturnType<typeof api.getMarketOpsAssetQuotes>>['quotes'], symbols: Set<string>, lane: Lane, dosmMax: number, stretchMin: number): any[] {
  const latestValuation = latestByTicker(valuations);
  const latestEroc = latestByTicker(eroc);
  const latestRisk = latestByTicker(riskReward as Array<{ ticker: string; trade_date?: string }>);
  const quoteMap = new Map(quotes.map(quote => [quote.ticker, quote]));
  return [...symbols].map(ticker => {
    const valuation: any = latestValuation.get(ticker);
    const erocRow: any = latestEroc.get(ticker);
    const risk: any = latestRisk.get(ticker);
    const dosm = asNumber(valuation?.dosm?.score);
    const vc = asNumber(valuation?.vc?.score);
    const fairValue = asNumber(valuation?.dosm?.fair_value) ?? asNumber(valuation?.vc?.fair_value);
    const raw = valuation?.dosm?.trace?.raw_metrics ?? valuation?.vc?.trace?.raw_metrics ?? {};
    const price = asNumber(quoteMap.get(ticker)?.price) ?? asNumber(raw.price);
    const premium = price != null && fairValue != null && fairValue > 0 ? price / fairValue - 1 : undefined;
    const fairValueGap = price != null && fairValue != null && price > 0 ? fairValue / price - 1 : undefined;
    const trace = erocRow?.trace ?? {};
    const regime = String(trace.regime ?? '');
    const technical = regime === 'fading_drift' || regime === 'climactic_extension' || Boolean(trace.reversal_candidate);
    const bearish = String(risk?.direction ?? '').toUpperCase() === 'BEARISH' || trace.direction === 'BEARISH';
    const bullish = String(risk?.direction ?? '').toUpperCase() === 'BULLISH' || trace.direction === 'BULLISH';
    const financial = valuation?.dosm?.trace?.component_scores ?? {};
    const balanceSheet = asNumber(financial.balance_sheet_score) ?? asNumber(financial.financial_resilience_score);
    const families = [valuation ? 'valuation and annual financials' : undefined, erocRow && technical ? 'EROC technical regime' : undefined, risk ? 'Risk/Reward breadth' : undefined].filter(Boolean) as string[];
    // The two strategic outcomes are mutually exclusive. Distress is only an
    // upside candidate when modeled fair value is above price; stretch is only
    // a downside candidate when modeled fair value is below price.
    const distressEligible = dosm != null && dosm < dosmMax && technical && (bullish || (fairValueGap != null && fairValueGap > 0)) && families.length >= MIN_EVIDENCE_FAMILIES;
    const stretchEligible = premium != null && premium >= stretchMin && fairValueGap != null && fairValueGap < 0 && bearish && families.length >= MIN_EVIDENCE_FAMILIES;
    const distressScore = Math.max(0, Math.min(100, (10 - (dosm ?? 10)) * 7 + (technical ? 18 : 0) + (bullish ? 16 : 0) + (fairValueGap != null && fairValueGap > 0 ? 12 : 0) + Math.max(0, balanceSheet ?? 0) * 2));
    const stretchScore = Math.max(0, Math.min(100, Math.min(50, (premium ?? 0) * 100) + (technical ? 22 : 0) + (bearish ? 18 : 0)));
    const selectedLane = lane === 'all'
      ? distressEligible && stretchEligible ? (distressScore >= stretchScore ? 'strategic_distress' : 'valuation_stretch')
        : distressEligible ? 'strategic_distress' : stretchEligible ? 'valuation_stretch' : null
      : lane === 'strategic_distress' && distressEligible ? 'strategic_distress'
        : lane === 'valuation_stretch' && stretchEligible ? 'valuation_stretch' : null;
    if (!selectedLane) return null;
    const score = selectedLane === 'strategic_distress'
      ? Math.max(0, Math.min(100, (10 - (dosm ?? 10)) * 7 + (technical ? 18 : 0) + (bullish ? 16 : 0) + (fairValueGap != null && fairValueGap > 0 ? 12 : 0) + Math.max(0, balanceSheet ?? 0) * 2))
      : Math.max(0, Math.min(100, Math.min(50, (premium ?? 0) * 100) + (technical ? 22 : 0) + (bearish ? 18 : 0)));
    const confidence = Math.min(100, families.length * 25 + (valuation?.confidence ?? 0) * 0.25);
    const strategicRiskReward = selectedLane === 'strategic_distress'
      ? { label: 'Strategic upside', tone: 'text-emerald-700 dark:text-emerald-300', detail: fairValueGap != null && fairValueGap > 0 ? `Modeled fair value is ${pct(fairValueGap)} above the canonical price, supported by recovery evidence.` : `Recovery setup is supported by ${technical ? 'a fading/reversal technical regime' : 'improving Risk/Reward breadth'}; fair-value recovery is not yet confirmed.` }
      : fairValueGap == null
        ? { label: 'Unresolved', tone: 'text-gray-600 dark:text-gray-400', detail: 'Fair value and canonical price are not both available.' }
        : { label: 'Downside risk', tone: 'text-red-700 dark:text-red-300', detail: `Modeled fair value is ${pct(Math.abs(fairValueGap))} below the canonical price with bearish corroboration.` };
    return { ticker, score, confidence, valuation, eroc: erocRow, risk, families, premium, balanceSheet, regime, lane: selectedLane, strategicRiskReward };
  }).filter(Boolean).sort((a: any, b: any) => (b.score - a.score));
}

export function MarketOpsNextBestOpportunitiesRoute() {
  const tenantId = useTenant();
  const [symbolsInput, setSymbolsInput] = useState('');
  const [lane, setLane] = useState<Lane>('all');
  const [dosmMax, setDosmMax] = useState(DISTRESS_DOSM_MAX);
  const [stretchMin, setStretchMin] = useState(STRETCH_PREMIUM_MIN);
  const [tickerFilter, setTickerFilter] = useState('');
  const [minimumScore, setMinimumScore] = useState('');
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [selectedOpportunity, setSelectedOpportunity] = useState<any | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({ key: 'score', direction: 'desc' });
  const assets = useMarketOpsAssets({ tenant_id: tenantId, universe_group: 'all_active', active_only: true, limit: 1000 });
  const quotes = useMarketOpsAssetQuotes(tenantId, 'all_active');
  const tenantSymbols = useMemo(() => new Set((assets.data?.assets ?? []).map(asset => asset.ticker.trim().toUpperCase()).filter(Boolean)), [assets.data]);
  const symbols = useMemo(() => symbolsInput.trim() ? new Set(symbolsInput.split(',').map(value => value.trim().toUpperCase()).filter(Boolean)) : tenantSymbols, [symbolsInput, tenantSymbols]);
  const valuation = useQuery({ queryKey: ['marketops-next-best-valuation', tenantId], queryFn: () => api.getMarketOpsValuation(tenantId, true), staleTime: 5 * 60_000, refetchOnMount: 'always' });
  const eroc = useQuery({ queryKey: ['marketops-next-best-eroc', tenantId], queryFn: () => api.getMarketOpsEROC(tenantId), staleTime: 5 * 60_000, refetchOnMount: 'always' });
  const riskReward = useMarketOpsRiskRewardSummaries(tenantId, 'all_active');
  const rows = useMemo(() => buildRows(valuation.data?.results ?? [], eroc.data?.results ?? [], riskReward.data?.summaries ?? [], quotes.data?.quotes ?? [], symbols, lane, dosmMax, stretchMin), [valuation.data, eroc.data, riskReward.data, quotes.data, symbols, lane, dosmMax, stretchMin]);
  const displayRows = useMemo(() => rows.filter(row => (!tickerFilter || row.ticker.includes(tickerFilter.trim().toUpperCase())) && (!minimumScore || row.score >= Number(minimumScore))).sort((a: any, b: any) => {
    const value = (row: any) => sort.key === 'ticker' ? row.ticker : sort.key === 'score' ? row.score : sort.key === 'risk' ? row.strategicRiskReward.label : [String(row.valuation?.trade_date ?? ''), String(row.eroc?.trade_date ?? ''), String(row.risk?.trade_date ?? '')].sort().at(-1) ?? '';
    const left = value(a); const right = value(b); const compared = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true });
    return sort.direction === 'asc' ? compared : -compared;
  }), [rows, tickerFilter, minimumScore, sort]);
  const toggleSort = (key: SortKey) => setSort(current => current.key === key ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: key === 'ticker' || key === 'risk' ? 'asc' : 'desc' });
  const sortableHeader = (title: string, key: SortKey) => <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 hover:text-brand-700">{title}<span className={sort.key === key ? 'text-brand-700' : 'text-gray-300'}>{sort.key === key ? sort.direction === 'asc' ? '↑' : '↓' : '↕'}</span></button>;
  const loading = valuation.isLoading || eroc.isLoading || riskReward.isLoading || quotes.isLoading;
  const error = valuation.error || eroc.error || riskReward.error || quotes.error;
  return <div className="space-y-3 text-gray-900 dark:text-gray-100">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h1 className="text-lg font-semibold">Strategic Opportunities</h1><p className="max-w-3xl text-xs text-gray-500 dark:text-gray-400">Research-only identification of durable strategic distress and valuation stretch. This is a prioritization lens, not a signal, recommendation, or trade instruction.</p></div><MarketOpsWatchlistSelector /></div>
    <section className="rounded border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800"><div className="flex flex-wrap items-end gap-3"><label className="text-xs font-medium text-gray-700 dark:text-gray-300">Asset override (optional)<input value={symbolsInput} onChange={event => setSymbolsInput(event.target.value)} placeholder={assets.isLoading ? 'Loading tenant default…' : 'Default tenant asset universe'} className="mt-1 block w-64 rounded border border-gray-300 bg-white px-2 py-1.5 font-mono text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" aria-label="Asset override" /></label><label className="text-xs font-medium text-gray-700 dark:text-gray-300">Research lane<select value={lane} onChange={event => setLane(event.target.value as Lane)} className="mt-1 block rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100"><option value="all">All strategic outcomes</option><option value="strategic_distress">Strategic Upside</option><option value="valuation_stretch">Downside Risk</option></select></label><label className="text-xs font-medium text-gray-700 dark:text-gray-300">DOSM poor threshold<input type="number" min="0" max="10" step="0.1" value={dosmMax} onChange={event => setDosmMax(Number(event.target.value))} className="mt-1 block w-20 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" /></label><label className="text-xs font-medium text-gray-700 dark:text-gray-300">Stretch minimum<input type="number" min="0" max="1" step="0.05" value={stretchMin} onChange={event => setStretchMin(Number(event.target.value))} className="mt-1 block w-20 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" /></label><span className="pb-1 text-xs text-gray-500 dark:text-gray-400">{symbols.size} tenant assets · {rows.length} evidence-qualified</span></div><p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">DOSM interpretation: below 5 is poor, 5 is neutral, above 5 is good. Strategic Upside requires poor DOSM plus a technical reversal and recovery corroboration.</p></section>
    {loading ? <LoadingState label="Loading research evidence..." /> : error ? <ErrorState error={error} /> : !rows.length ? <EmptyState message="No evidence-qualified opportunities in this tenant cohort yet. Broaden the asset list or wait for the next complete valuation, EROC, and Risk/Reward observations." /> : <div className="overflow-x-auto rounded border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"><table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800"><thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400"><tr><th className="px-3 py-2">{sortableHeader('Asset', 'ticker')}<div><input value={tickerFilter} onChange={event => setTickerFilter(event.target.value)} placeholder="Filter ticker" className="mt-1 w-28 rounded border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" aria-label="Filter opportunities by ticker" /></div></th><th className="px-3 py-2">{sortableHeader('Research priority', 'score')}<div><input value={minimumScore} onChange={event => setMinimumScore(event.target.value)} type="number" min="0" max="100" placeholder="Min score" className="mt-1 w-20 rounded border border-gray-300 bg-white px-2 py-1 text-[11px] font-normal text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100" aria-label="Minimum opportunity score" /></div></th><th className="px-3 py-2">{sortableHeader('Strategic Risk/Reward', 'risk')}</th><th className="px-3 py-2">Why it qualifies</th><th className="px-3 py-2">Evidence families</th><th className="px-3 py-2">{sortableHeader('Freshness', 'freshness')}</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-800">{displayRows.map((row: any) => <tr key={row.ticker} onClick={() => setSelectedOpportunity(selectedOpportunity?.ticker === row.ticker ? null : row)} className={`cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/70 ${selectedOpportunity?.ticker === row.ticker ? 'bg-brand-50 dark:bg-brand-950/30' : ''}`} aria-label={`Inspect ${row.ticker} opportunity`}><td className="px-3 py-3"><button type="button" onClick={event => { event.stopPropagation(); setSelectedTicker(selectedTicker === row.ticker ? null : row.ticker); }} className="font-mono font-semibold text-brand-700 underline dark:text-brand-200">{row.ticker}</button><div className="text-[11px] text-gray-500 dark:text-gray-400">{row.lane === 'strategic_distress' ? 'Strategic distress' : 'Valuation stretch'}</div></td><td className="px-3 py-3"><div className="font-semibold">{row.score.toFixed(0)} / 100</div><div className="text-xs text-gray-500 dark:text-gray-400">evidence confidence {row.confidence.toFixed(0)}%</div></td><td className="px-3 py-3"><div className={`text-xs font-semibold ${row.strategicRiskReward.tone}`}>{row.strategicRiskReward.label}</div><div className="mt-1 max-w-xs text-[11px] text-gray-500 dark:text-gray-400">{row.strategicRiskReward.detail}</div></td><td className="max-w-sm px-3 py-3 text-xs text-gray-700 dark:text-gray-300">{row.lane === 'strategic_distress' ? <>DOSM {row.valuation?.dosm?.score?.toFixed(1) ?? '—'} with {row.regime ? label(row.regime) : 'persistent weakness'}; balance-sheet resilience {row.balanceSheet == null ? 'not available' : `${row.balanceSheet.toFixed(1)} / 10`}.</> : <>Estimated fair-value stretch {pct(row.premium)} with {row.regime ? label(row.regime) : 'technical weakness'} and {row.risk?.direction?.toLowerCase() ?? 'directional'} breadth.</>}</td><td className="px-3 py-3 text-xs text-gray-600 dark:text-gray-400">{row.families.map((family: string) => <div key={family}>✓ {family}</div>)}</td><td className="px-3 py-3 text-xs text-gray-600 dark:text-gray-400">Valuation {row.valuation?.trade_date ?? '—'}<br />EROC {row.eroc?.trade_date ?? '—'}<br />Risk/Reward {row.risk?.trade_date ?? '—'}</td></tr>)}</tbody></table><div className="border-t border-gray-200 px-3 py-2 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">Showing {displayRows.length} of {rows.length} evidence-qualified assets.</div></div>}
    {selectedOpportunity ? <NextBestOpportunityDrawer row={selectedOpportunity} onClose={() => setSelectedOpportunity(null)} /> : null}
    {selectedTicker ? (() => { const selectedAsset = (assets.data?.assets ?? []).find((asset) => asset.ticker.toUpperCase() === selectedTicker); return selectedAsset ? <AssetDetailDrawer asset={selectedAsset} tenantId={tenantId} onClose={() => setSelectedTicker(null)} /> : null; })() : null}
  </div>;
}

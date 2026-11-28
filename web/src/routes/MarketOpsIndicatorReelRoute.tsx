import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import {
  useMarketOpsAssets,
  useMarketOpsHypothesisEvaluations,
  useMarketOpsHypothesesList,
  useMarketOpsIntradayConditions,
} from "../api/queries";
import { useTenant } from "../auth/session";
import {
  MarketOpsWatchlistSelector,
  useMarketOpsWatchlistContext,
} from "../components/MarketOpsWatchlistContext";
import { activeMarketOpsIndicators } from "../lib/marketopsActiveIndicators";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { AssetDetailDrawer } from "./MarketOpsAssetsRoute";

const priority = (tone: string) =>
  tone === "negative" || tone === "positive" ? 0 : 1;
const stamp = (value: string) =>
  new Date(value).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
// An EOD session is a trading-date boundary, not a wall-clock observation. Parse
// it at midday UTC so browsers in Americas time zones cannot render the prior day.
const completedSession = (value: string) =>
  `Completed session · ${new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })}`;
const label = (value: string) =>
  value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
const pct = (value?: number) =>
  value == null ? "—" : `${(value * 100).toFixed(0)}%`;
function requirements(value: unknown) {
  return Array.isArray(value)
    ? value.map((item: any) =>
        typeof item === "string" ? item : (item.feature_key ?? "evidence"),
      )
    : [];
}
function models(definitions: any[], evaluations: any[]) {
  return definitions.map((definition) => {
    const key = `${definition.hypothesis_key}|${definition.hypothesis_version}`;
    const rows = evaluations.filter(
      (row) => `${row.hypothesis_key}|${row.hypothesis_version}` === key,
    );
    const formed = rows.filter((row) => row.triggered === true);
    const eligible = rows.filter(
      (row) => row.triggered !== true && row.eligible === true,
    );
    const blocked = rows.filter(
      (row) => row.triggered !== true && row.eligible !== true,
    );
    const blockers = new Map<string, number>();
    blocked.forEach((row) =>
      (row.reason_codes ?? []).forEach((reason: string) =>
        blockers.set(reason, (blockers.get(reason) ?? 0) + 1),
      ),
    );
    return {
      key,
      definition,
      formed,
      eligible,
      blocked,
      blockers: [...blockers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    };
  });
}

function promoteLiveEvents(events: any[]) {
  const conditionsBySymbol = new Map<string, number>();
  events.forEach((event) =>
    conditionsBySymbol.set(
      event.symbol,
      (conditionsBySymbol.get(event.symbol) ?? 0) + 1,
    ),
  );
  return events
    .map((event) => {
      const raw = Math.max(0, Number(event.score) || 0);
      const priceMove =
        event.key === "session_move_up" || event.key === "session_move_down";
      const rangeExtreme =
        event.key === "near_52w_high" || event.key === "near_52w_low";
      const magnitude = priceMove
        ? Math.min(75, 25 + raw * 15)
        : rangeExtreme
          ? Math.min(75, 35 + Math.max(0, raw - 90) * 4)
          : Math.min(65, raw);
      const corroboration = Math.min(
        15,
        Math.max(0, (conditionsBySymbol.get(event.symbol) ?? 1) - 1) * 15,
      );
      const ageMinutes = Math.max(
        0,
        (Date.now() - Date.parse(event.asOf)) / 60000,
      );
      const recency =
        ageMinutes <= 20 ? 10 : ageMinutes <= 35 ? 6 : ageMinutes <= 60 ? 2 : 0;
      const directional = event.tone === "neutral" ? 0 : 5;
      const penalty = event.stale ? 30 : 0;
      const consequence = Math.max(
        0,
        Math.min(
          100,
          Math.round(
            magnitude + corroboration + recency + directional - penalty,
          ),
        ),
      );
      const consequenceLabel =
        consequence >= 75
          ? "High consequence"
          : consequence >= 50
            ? "Heightened"
            : "Monitor";
      return { ...event, consequence, consequenceLabel };
    })
    .sort(
      (left, right) =>
        right.consequence - left.consequence ||
        right.asOf.localeCompare(left.asOf) ||
        left.symbol.localeCompare(right.symbol),
    );
}

function HypothesisMonitor({
  list,
  selectedKey,
  onSelect,
}: {
  list: any[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  const selected =
    list.find((item) => item.key === selectedKey) ??
    list.slice().sort((a, b) => b.formed.length - a.formed.length)[0];
  if (!list.length)
    return (
      <section className="rounded border border-gray-200 bg-white p-3">
        <h2 className="text-sm font-semibold">Hypothesis Monitor</h2>
        <p className="mt-1 text-xs text-gray-500">
          No registered research hypotheses are available.
        </p>
      </section>
    );
  return (
    <aside className="space-y-3 xl:sticky xl:top-3 xl:self-start">
      <section className="rounded border border-gray-200 bg-white">
        <div className="border-b border-gray-200 bg-gray-50 p-3">
          <h2 className="text-sm font-semibold">Hypothesis Monitor</h2>
          <p className="mt-1 text-[11px] text-gray-500">
            Select a deterministic model to focus the reel on assets where it is
            currently formed.
          </p>
        </div>
        <div className="max-h-[320px] space-y-1 overflow-y-auto p-2">
          {list.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelect(item.key === selectedKey ? "" : item.key)}
              className={`w-full rounded border p-2 text-left transition-colors ${item.key === selected?.key ? "border-brand-400 bg-brand-50" : "border-gray-200 bg-white hover:border-brand-300 hover:bg-gray-50"}`}
            >
              <div className="text-xs font-semibold text-gray-900">
                {item.definition.title}
              </div>
              <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                <span className="rounded border border-green-200 bg-green-50 px-1 text-green-700">
                  Formed {item.formed.length}
                </span>
                <span className="rounded border border-amber-200 bg-amber-50 px-1 text-amber-700">
                  Eligible {item.eligible.length}
                </span>
                <span className="rounded border border-gray-200 bg-gray-50 px-1 text-gray-600">
                  Blocked {item.blocked.length}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
      {selected ? (
        <section className="rounded border border-brand-200 bg-brand-50 p-3">
          <div className="text-xs font-semibold text-brand-900">
            {selected.definition.title}
          </div>
          <p className="mt-1 text-[11px] text-gray-700">
            {selected.definition.description}
          </p>
          <p className="mt-2 text-[11px] text-gray-600">
            {selected.definition.rationale}
          </p>
          <div className="mt-3">
            <div className="text-[11px] font-medium text-gray-700">
              Required evidence
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {requirements(selected.definition.required_features)
                .concat(requirements(selected.definition.required_transitions))
                .map((item: string) => (
                  <code
                    key={item}
                    className="rounded border border-brand-100 bg-white px-1 py-0.5 text-[10px] text-gray-700"
                  >
                    {item}
                  </code>
                ))}
            </div>
          </div>
          <div className="mt-3 border-t border-brand-100 pt-2">
            <div className="text-[11px] font-medium text-gray-700">
              Current formation · {selected.formed.length}
            </div>
            {selected.formed.length ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {selected.formed.map((row: any) => (
                  <Link
                    key={row.evaluation_id}
                    to="/marketops/state"
                    search={{
                      symbol: row.symbol,
                      session_date: row.session_date?.slice(0, 10),
                      tab: "hypotheses",
                      hypothesis_key: row.hypothesis_key,
                      hypothesis_version: row.hypothesis_version,
                    }}
                    className="rounded border border-brand-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-brand-800 hover:bg-yellow-50"
                  >
                    {row.symbol} · {pct(row.trigger_score)}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-gray-500">
                No asset currently satisfies the complete rule.
              </p>
            )}
          </div>
          {selected.blockers.length ? (
            <div className="mt-3 text-[11px] text-gray-600">
              Common evidence gaps:{" "}
              {selected.blockers
                .map(
                  ([reason, count]: [string, number]) =>
                    `${label(reason)} · ${count}`,
                )
                .join(" · ")}
            </div>
          ) : null}
        </section>
      ) : null}
    </aside>
  );
}

function IndicatorCards({
  events,
  selected,
  onSelect,
  live,
}: {
  events: any[];
  selected: string;
  onSelect: (key: string) => void;
  live: boolean;
}) {
  if (!events.length)
    return (
      <EmptyState
        message={
          live
            ? "No current intraday condition exceeds a monitoring threshold."
            : "No completed-session Market State indicators match the current filters."
        }
      />
    );
  return (
    <div className="space-y-2">
      {events.map((event) => {
        const completed = !live || event.marketStatus === "end_of_day";
        return (
          <div key={event.eventId}>
            <button
              type="button"
              onClick={() =>
                onSelect(selected === event.eventId ? "" : event.eventId)
              }
              className={`w-full rounded border p-3 text-left transition-colors ${event.tone === "positive" ? "border-green-200 bg-green-50" : event.tone === "negative" ? "border-red-200 bg-red-50" : "border-gray-200 bg-white"} hover:border-brand-400`}
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono text-sm font-semibold">
                    {event.symbol}
                  </span>
                  {live ? (
                    <span
                      className={
                        event.consequence >= 75
                          ? "ml-2 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700"
                          : event.consequence >= 50
                            ? "ml-2 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700"
                            : "ml-2 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-medium text-gray-600"
                      }
                      title="Consequence rank combines condition magnitude, concurrent conditions, snapshot freshness, and stale-data penalty."
                    >
                      {event.consequenceLabel} ·{" "}
                      {(event.consequence / 10).toFixed(1)}
                    </span>
                  ) : null}
                  <span className="ml-2 text-sm font-medium">
                    {event.title}
                  </span>
                  <div className="mt-1 text-xs text-gray-600">
                    {event.detail}
                  </div>
                </div>
                <div className="text-right text-[11px] text-gray-500">
                  <div>
                    {completed ? "completed session" : event.marketStatus}
                  </div>
                  <div>
                    {completed
                      ? completedSession(event.session || event.asOf)
                      : stamp(event.asOf)}
                  </div>
                </div>
              </div>
            </button>
            {selected === event.eventId ? (
              <div className="mt-1 rounded border border-brand-200 bg-brand-50 p-3 text-xs">
                {live && !completed ? <p className="text-gray-700">{event.interpretation} This 15-minute snapshot is a current condition, not a daily hypothesis or recommendation.</p> : null}
                {event.analystQuestion ? (
                  <p className="mt-1 text-gray-600">
                    Analyst question: {event.analystQuestion}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function MarketOpsIndicatorReelRoute() {
  const tenant = useTenant();
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const assets = useMarketOpsAssets({
    tenant_id: tenant,
    universe_group: "all_active",
    active_only: true,
    limit: 1000,
  });
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest(
        'a[href*="/marketops/state"]',
      ) as HTMLAnchorElement | null;
      if (!link) return;
      const symbol = new URL(link.href).searchParams.get("symbol");
      if (!symbol) return;
      event.preventDefault();
      setSelectedTicker(symbol);
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, []);
  const asset = selectedTicker
    ? (assets.data?.assets ?? []).find(
        (item) => item.ticker.toUpperCase() === selectedTicker.toUpperCase(),
      )
    : null;
  return (
    <>
      <MarketOpsIndicatorReelContent />
      {asset ? (
        <AssetDetailDrawer
          asset={asset}
          tenantId={tenant}
          onClose={() => setSelectedTicker(null)}
        />
      ) : null}
    </>
  );
}

function MarketOpsIndicatorReelContent() {
  const tenant = useTenant();
  const watchlist = useMarketOpsWatchlistContext();
  const states = useQuery({
    queryKey: ["marketops-indicator-reel", tenant],
    queryFn: () => api.listMarketOpsStates({ tenant_id: tenant, limit: 200 }),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const intraday = useMarketOpsIntradayConditions(tenant, "all_active");
  const evaluations = useMarketOpsHypothesisEvaluations({
    tenant_id: tenant,
    invalidated: false,
    limit: 2000,
  });
  const definitions = useMarketOpsHypothesesList({
    tenant_id: tenant,
    limit: 200,
  });
  const [search, setSearch] = useState("");
  const [tone, setTone] = useState("");
  const [selectedEvent, setSelectedEvent] = useState("");
  const [selectedHypothesis, setSelectedHypothesis] = useState("");
  const [horizon, setHorizon] = useState<"live" | "eod" | "all">("live");
  const currentEvaluations = useMemo(() => {
    const grouped = new Map<string, any[]>();
    (evaluations.data?.hypothesis_evaluations ?? [])
      .filter(
        (row) =>
          !watchlist.available ||
          watchlist.tickerSet.has(row.symbol.toUpperCase()),
      )
      .forEach((row) => {
        const key =
          row.symbol + "|" + row.hypothesis_key + "|" + row.hypothesis_version;
        const rows = grouped.get(key) ?? [];
        rows.push(row);
        grouped.set(key, rows);
      });
    return [...grouped.values()].map(
      (rows) =>
        rows.sort((left, right) =>
          right.as_of_time.localeCompare(left.as_of_time),
        )[0],
    );
  }, [evaluations.data, watchlist]);
  const hypotheses = useMemo(
    () => models(definitions.data?.hypotheses ?? [], currentEvaluations),
    [definitions.data, currentEvaluations],
  );
  const activeHypothesis = hypotheses.find(
    (item) => item.key === selectedHypothesis,
  );
  const formedSymbols = useMemo(
    () =>
      new Set((activeHypothesis?.formed ?? []).map((row: any) => row.symbol)),
    [activeHypothesis],
  );
  const matches = (item: any) =>
    (!watchlist.available ||
      watchlist.tickerSet.has(item.symbol.toUpperCase())) &&
    (!search ||
      item.symbol.includes(search.toUpperCase()) ||
      item.title.toLowerCase().includes(search.toLowerCase())) &&
    (!tone || item.tone === tone) &&
    (!activeHypothesis || formedSymbols.has(item.symbol));
  const eodEvents = useMemo(() => {
    const latest = new Map<string, any>();
    for (const state of states.data?.market_states ?? []) {
      const prior = latest.get(state.symbol);
      if (!prior || state.as_of_time > prior.as_of_time)
        latest.set(state.symbol, state);
    }
    const output: any[] = [];
    for (const state of latest.values()) {
      const payload: any = state.state_payload ?? {};
      const observations = (payload.features ?? []).map((item: any) => ({
        featureKey: item.feature_key ?? "",
        qualityState: item.quality_state ?? "",
        numericValue: item.numeric_value ?? null,
        textValue: item.text_value ?? null,
      }));
      const transitions = (payload.transitions ?? []).map((item: any) => ({
        transitionId: item.transition_id ?? "",
        featureKey: item.feature_key ?? "",
        qualityState: item.quality_state ?? "",
        transitionValue: item.transition_value ?? null,
        zscore: item.zscore ?? null,
        percentile: item.percentile ?? null,
      }));
      for (const indicator of activeMarketOpsIndicators(
        observations,
        transitions,
      ))
        output.push({
          ...indicator,
          symbol: state.symbol,
          session: state.session_date,
          asOf: state.as_of_time,
          eventId: `eod:${state.market_state_id}:${indicator.key}`,
        });
    }
    return output
      .filter(matches)
      .sort(
        (a, b) =>
          priority(a.tone) - priority(b.tone) ||
          b.asOf.localeCompare(a.asOf) ||
          a.symbol.localeCompare(b.symbol),
      );
  }, [states.data, search, tone, activeHypothesis, formedSymbols, watchlist]);
  const liveEvents = useMemo(
    () =>
      (intraday.data?.snapshots ?? [])
        .flatMap((snapshot) =>
          snapshot.conditions.map((condition) => ({
            ...condition,
            detail: condition.evidence,
            symbol: snapshot.ticker,
            session: snapshot.as_of_time,
            asOf: snapshot.as_of_time,
            marketStatus: snapshot.market_status,
            stale: snapshot.stale,
            eventId: `live:${snapshot.snapshot_id}:${condition.key}`,
          })),
        )
        .filter(matches)
        .sort(
          (a, b) =>
            priority(a.tone) - priority(b.tone) ||
            b.asOf.localeCompare(a.asOf) ||
            a.symbol.localeCompare(b.symbol),
        ),
    [intraday.data, search, tone, activeHypothesis, formedSymbols, watchlist],
  );
  const promotedLiveEvents = useMemo(
    () => promoteLiveEvents(liveEvents),
    [liveEvents],
  );
  const loading =
    states.isLoading || evaluations.isLoading || definitions.isLoading;
  const error = states.error ?? evaluations.error ?? definitions.error;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Market Intelligence</h1>
          <p className="text-xs text-gray-500">
            Current intraday conditions and completed-session deterministic
            research across the selected watchlist. Evidence supports analyst
            review; it is not a recommendation.
          </p>
        </div>
        <MarketOpsWatchlistSelector />
      </div>
      <div className="flex flex-wrap gap-2 rounded border border-gray-200 bg-white p-2">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search asset or indicator"
          className="rounded border border-gray-300 px-2 py-1 text-xs"
        />
        <select
          value={tone}
          onChange={(event) => setTone(event.target.value)}
          className="rounded border border-gray-300 px-2 py-1 text-xs"
        >
          <option value="">All conditions</option>
          <option value="positive">Positive</option>
          <option value="negative">Negative</option>
          <option value="neutral">Context</option>
        </select>
        <div
          className="inline-flex overflow-hidden rounded border border-gray-300 text-xs"
          aria-label="Evidence horizon"
        >
          {(
            [
              ["live", "Live intraday"],
              ["eod", "EOD research"],
              ["all", "All"],
            ] as const
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              onClick={() => setHorizon(value)}
              className={`px-2 py-1 ${horizon === value ? "bg-brand-600 text-white" : "bg-white text-gray-600 hover:bg-yellow-50"}`}
            >
              {text}
            </button>
          ))}
        </div>
        {activeHypothesis ? (
          <button
            type="button"
            onClick={() => setSelectedHypothesis("")}
            className="rounded border border-brand-300 bg-brand-50 px-2 py-1 text-xs text-brand-800 hover:bg-yellow-50"
          >
            Showing formed · clear hypothesis
          </button>
        ) : null}
      </div>
      {loading ? (
        <LoadingState label="Loading market intelligence..." />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
          <main className="min-w-0 space-y-4">
            {horizon !== "eod" ? (
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Live intraday conditions
                    </h2>
                    <p className="text-[11px] text-gray-500">
                      Latest persisted 15-minute monitor snapshot. Current
                      conditions do not change EOD hypotheses.
                    </p>
                  </div>
                  <span className="text-[11px] text-gray-500">
                    {promotedLiveEvents.length} condition
                    {promotedLiveEvents.length === 1 ? "" : "s"}
                    {intraday.isError ? " · monitor unavailable" : ""}
                  </span>
                </div>
                <IndicatorCards
                  events={promotedLiveEvents}
                  selected={selectedEvent}
                  onSelect={setSelectedEvent}
                  live
                />
              </section>
            ) : null}
            {horizon !== "live" ? (
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Completed-session research
                    </h2>
                    <p className="text-[11px] text-gray-500">
                      Durable Market State evidence used by deterministic
                      research hypotheses.
                    </p>
                  </div>
                  {activeHypothesis ? (
                    <span className="text-[11px] text-brand-700">
                      Filtered to {activeHypothesis.definition.title}
                    </span>
                  ) : (
                    <span className="text-[11px] text-gray-500">
                      {eodEvents.length} indicator
                      {eodEvents.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <IndicatorCards
                  events={eodEvents}
                  selected={selectedEvent}
                  onSelect={setSelectedEvent}
                  live={false}
                />
              </section>
            ) : null}
          </main>
          <HypothesisMonitor
            list={hypotheses}
            selectedKey={selectedHypothesis}
            onSelect={setSelectedHypothesis}
          />
        </div>
      )}
    </div>
  );
}

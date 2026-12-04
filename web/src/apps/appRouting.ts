// Pure app-routing helpers. No React, no DOM — fully unit-testable.
import type { AppProfile, SubscriberSubscriptionFeature } from '../types';

// All frontend route paths used by app nav/selector. Must stay a subset of the
// routes registered in router.tsx so TanStack Router's typed <Link to=... />
// accepts them.
export type AppRoutePath =
  | '/admin/dashboard'
  | '/admin/runs'
  | '/admin/raw-events'
  | '/admin/normalized-events'
  | '/admin/idempotency'
  | '/admin/sources'
  | '/admin/pipelines'
  | '/admin/rules'
  | '/admin/replay'
  | '/admin/signals'
  | '/admin/alerts'
  | '/admin/insights'
  | '/admin/algorithms'
  | '/admin/access'
  | '/admin/system'
  | '/admin/storage'
  | '/admin/subscriptions'
  | '/admin/orchestration'
  | '/'
  | '/runs'
  | '/raw-events'
  | '/normalized-events'
  | '/idempotency'
  | '/sources'
  | '/pipelines'
  | '/rules'
  | '/replay'
  | '/signals'
  | '/alerts'
  | '/insights'
  | '/system'
  | '/marketops/dashboard'
  | '/marketops/profile'
  | '/marketops/providers'
  | '/marketops/raw-events'
  | '/marketops/normalized'
  | '/marketops/signals'
  | '/marketops/review'
  | '/marketops/alerts'
  | '/marketops/replay'
  | '/marketops/pipelines'
  | '/marketops/health'
  | '/marketops/assets'
  | '/marketops/watchlists'
  | '/marketops/hypotheses'
  | '/marketops/indicator-reel'
  | '/marketops/state'
  | '/marketops/dsm'
  | '/marketops/valuation'
  | '/marketops/eroc' | '/marketops/earnings'
  | '/marketops/opportunities'
  | '/marketops/next-best-opportunities'
  | '/marketops/assurance'
  | '/marketops/sectors'
  | '/marketops/backtests'
  | '/marketops/syncratic'
  | '/marketops/pricing'
  | '/marketops/algorithms'
  | '/marketops/settings'
  | '/marketops/tools'
  | '/cyberops'
  | '/cyberops/dashboard'
  | '/cyberops/anomalies'
  | '/cyberops/settings'
  | '/cyberops/signals'
  | '/cyberops/alerts'
  | '/cyberops/insights'
  ;

export type MetadataFilter = { app_id?: string; domain?: string; use_case?: string };

export interface NavItem {
  module: string;
  to: AppRoutePath;
  label: string;
  group: string;
  subscriptionFeature?: SubscriberSubscriptionFeature;
}

// Detect the active app from its route prefix. Every other path (including "/"
// and all existing console routes) is the administration console.
export function appIdFromPathname(pathname: string): string {
  const p = pathname || '/';
  if (p === '/marketops' || p.startsWith('/marketops/')) return 'marketops';
  if (p === '/cyberops' || p.startsWith('/cyberops/')) return 'cyberops';
  if (p === '/streams' || p.startsWith('/streams/')) return 'streams';
  if (p === '/narrativeops' || p.startsWith('/narrativeops/')) return 'narrativeops';
  return 'console';
}

// Metadata filter applied to G066-aware list APIs (raw/normalized/signals/
// alerts/insights). Console is unscoped; use-case-specific apps are scoped by
// app_id and domain. use_case is not forced globally.
export function metadataFilterForApp(appId: string): MetadataFilter {
  if (appId === 'marketops') return { app_id: 'marketops', domain: 'market_data' };
  if (appId === 'cyberops') return { app_id: 'cyberops', domain: 'security' };
  return {};
}

// Resolve the route to land on when selecting an app. Console uses the frontend
// index "/"; other apps use the profile's default_route.
export function defaultRouteForApp(profile: AppProfile): AppRoutePath {
  if (profile.app_id === 'console') return '/';
  return profile.default_route as AppRoutePath;
}

const CONSOLE_NAV: NavItem[] = [
  { module: 'dashboard', to: '/admin/dashboard', label: 'Dashboard', group: 'Operations' }, { module: 'runs', to: '/admin/runs', label: 'Runs', group: 'Operations' }, { module: 'pipelines', to: '/admin/pipelines', label: 'Pipelines', group: 'Operations' }, { module: 'signals', to: '/admin/signals', label: 'Signals', group: 'Operations' }, { module: 'alerts', to: '/admin/alerts', label: 'Alerts', group: 'Operations' },
  { module: 'raw_events', to: '/admin/raw-events', label: 'Raw Events', group: 'Data' }, { module: 'normalized', to: '/admin/normalized-events', label: 'Normalized', group: 'Data' }, { module: 'sources', to: '/admin/sources', label: 'Sources', group: 'Data' }, { module: 'storage', to: '/admin/storage', label: 'Storage', group: 'Data' }, { module: 'idempotency', to: '/admin/idempotency', label: 'Idempotency', group: 'Data' },
  { module: 'access', to: '/admin/access', label: 'Access', group: 'Governance' }, { module: 'subscriptions', to: '/admin/subscriptions', label: 'Subscriptions', group: 'Governance' },
  { module: 'orchestration', to: '/admin/orchestration', label: 'Orchestration', group: 'Orchestration' },
  { module: 'algorithms', to: '/admin/algorithms', label: 'Algorithms', group: 'System' }, { module: 'insights', to: '/admin/insights', label: 'Insights', group: 'System' }, { module: 'rules', to: '/admin/rules', label: 'Rules', group: 'System' }, { module: 'replay', to: '/admin/replay', label: 'Replay', group: 'System' }, { module: 'health', to: '/admin/system', label: 'System', group: 'System' },
];

const MARKETOPS_NAV: NavItem[] = [
  { module: 'dashboard', to: '/marketops/dashboard', label: 'Dashboard', group: 'Overview' },
  { module: 'profile', to: '/marketops/profile', label: 'Profile', group: 'Overview' },
  { module: 'indicator_reel', to: '/marketops/indicator-reel', label: 'Market Intelligence', group: 'Discover' },
  { module: 'symbols', to: '/marketops/assets', label: 'Assets', group: 'Discover' },
  { module: 'watchlists', to: '/marketops/watchlists', label: 'Watchlists', group: 'Discover' },
  { module: 'review', to: '/marketops/review', label: 'Review Queue', group: 'Analyze' },
  { module: 'state', to: '/marketops/state', label: 'Market State', group: 'Analyze' },
  { module: 'valuation', to: '/marketops/valuation', label: 'Value & Distressed Opportunity Intelligence', group: 'Analyze', subscriptionFeature: 'value_intelligence' },
  { module: 'eroc', to: '/marketops/eroc', label: 'Exhaustive Reversal', group: 'Analyze', subscriptionFeature: 'distressed_opportunity_intelligence' },
  { module: 'earnings', to: '/marketops/earnings', label: 'Earnings Opportunity Intelligence', group: 'Analyze', subscriptionFeature: 'earnings_opportunity_intelligence' },
  { module: 'sectors', to: '/marketops/sectors', label: 'Sector Rotation Intelligence', group: 'Analyze' },
  { module: 'opportunities', to: '/marketops/opportunities', label: 'Opportunities', group: 'Opportunities' },
  { module: 'next_best_opportunities', to: '/marketops/next-best-opportunities', label: 'Strategic Opportunities', group: 'Opportunities' },
  { module: 'syncratic', to: '/marketops/syncratic', label: 'Syncratic Intelligence', group: 'Opportunities' },
  { module: 'tools', to: '/marketops/tools', label: 'Tools', group: 'Settings' },
  { module: 'settings', to: '/marketops/settings', label: 'Settings', group: 'Settings' },
];

const CYBEROPS_NAV: NavItem[] = [
  { module: "dashboard", to: "/cyberops/dashboard", label: "Dashboard", group: "Overview" },
  { module: "anomalies", to: "/cyberops/anomalies", label: "Anomalies", group: "Investigate" },
  { module: "insights", to: "/cyberops/insights", label: "Insights", group: "Investigate" },
  { module: "signals", to: "/cyberops/signals", label: "Signals", group: "Investigate" },
  { module: "alerts", to: "/cyberops/alerts", label: "Alerts", group: "Investigate" },
  { module: "settings", to: "/cyberops/settings", label: "Settings", group: "Settings" },
];

// Nav is an explicit per-app route set matching the G067 Required Outcome +
// Routing Work. The backend profile's enabled_modules is consumed for the app
// selector/labels but does not fully cover the desired nav (it omits several
// existing console routes and several MarketOps route aliases), and removing/
// renaming existing console routes is a non-goal — so nav is not gated by
// enabled_modules.
export function navForApp(appId: string): NavItem[] {
  if (appId === 'marketops') return MARKETOPS_NAV;
  if (appId === 'cyberops') return CYBEROPS_NAV;
  return CONSOLE_NAV;
}

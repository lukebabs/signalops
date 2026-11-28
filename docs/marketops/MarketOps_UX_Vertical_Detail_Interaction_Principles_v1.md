# MarketOps UX: Vertical Detail Interaction Principles v1

## Purpose

MarketOps is an analyst workbench, not a sequence of disconnected detail pages. Lists and queues should preserve the analyst's place, while detail appears in a consistent vertical surface that can be inspected and dismissed without losing context.

## Core interaction model

### Keep the working set visible

Selecting an item should not navigate away from the list, reset filters, or move the analyst to a new route merely to inspect evidence. The underlying list remains visible and stable while detail is presented in a right-side slide-over. On narrow screens, the same surface becomes a full-screen sheet.

### Separate asset inspection from workflow inspection

There are two intentional selection semantics:

- Selecting an asset name or ticker opens the canonical shared **Asset Detail** drawer. This is the consistent, read-only view of persisted MarketOps evidence and intelligence.
- Selecting a queue, opportunity, earnings, or other workflow row opens that workflow's own detail drawer. It explains the workflow record, status, evidence, and available analyst actions without replacing the canonical asset view.

This distinction lets an analyst move from “what is true about this asset?” to “why is this item in this workflow?” without conflating the two questions.

### Apply the distinction consistently within analytical tables

The same table may expose both interaction types. In Value Intelligence, Distressed Opportunity Intelligence, Exhaustive Reversal, and future analytical queues:

- Clicking the row body opens the workflow or analytical-context drawer (for example, DOSM/VC provenance or EROC reversal evidence).
- Clicking the company name or ticker opens the canonical Asset Detail drawer.
- The asset click must prevent route navigation; `/marketops/state` is an available deep link, not the default interaction for an in-context selection.
- Workflow evidence belongs in the vertical drawer, never as an inline expansion that shifts table rows.

### Reuse the canonical asset surface

Asset cards are implemented once and reused across Assets, Review Queue, Strategic Opportunities, Earnings Opportunity Intelligence, and future workbenches. New surfaces should pass the selected symbol to the shared drawer rather than duplicate cards or create a competing asset-detail route.

### Carry asset context into every workflow drawer

Any workflow or analytical drawer that is opened for an asset must identify the asset before presenting workflow evidence. Its sticky header must include the canonical company/display name, ticker, and the latest available Global EOD close and session date when persisted metadata exists. The workflow label and subtitle remain visible alongside that context (for example, “Exhaustive Reversal” and “Reversal evidence and calculation provenance”). A ticker alone is insufficient because analysts can reach the same drawer from multiple queues.

### Preserve workflow identity

Review Queue, Opportunity Ledger, Strategic Opportunities, and Earnings remain distinct workflows. A shared drawer is an interaction pattern, not a reason to merge their records, APIs, lifecycle semantics, or navigation labels.

## Visual and accessibility rules

- Use a right-side overlay with a clear boundary, shadow, and stable sticky header.
- Provide an explicit **Close** control, backdrop dismissal where appropriate, and keyboard Escape handling.
- Expose the surface as an accessible dialog with an asset/workflow-specific label.
- Keep light and dark themes legible: status badges, evidence text, close controls, and provider-independent data must meet contrast requirements in both modes.
- Keep the list row compact; do not place the full detail card inline or shift neighboring rows during inspection.
- On mobile, use a full-height sheet with the same information hierarchy and close behavior.

## Data and routing boundaries

The drawer is read-only evidence presentation. Opening or closing it must not ingest data, mutate a watchlist, alter an opportunity disposition, or trigger provider polling. Existing routes and APIs remain stable; direct navigation to a workflow route remains supported for sharing and reloads.

## Acceptance criteria for future workbenches

Before introducing a new detail interaction, verify:

1. Asset/ticker selection opens the shared Asset Detail drawer.
2. Workflow-row selection opens a workflow-specific drawer when workflow context is required.
3. The list's filters, sort, scroll position, and route remain intact after close.
4. The surface is usable in light mode, dark mode, desktop, and mobile widths.
5. Playwright coverage asserts open, close, direct asset selection, workflow-row selection, and no unintended route navigation.

For analytical tables, the regression must additionally assert that row-body and ticker clicks open different dialog labels and that both preserve the originating route.

These principles make vertical detail a platform interaction contract rather than a page-specific redesign.

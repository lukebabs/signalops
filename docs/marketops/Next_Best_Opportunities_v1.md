# Strategic Opportunities v1

## Purpose

Next Best Opportunities is a research-only MarketOps workbench for prioritising assets that deserve deeper analyst review over a strategic horizon. It does not create signals, alerts, recommendations, trades, or provider requests.

The workbench evaluates the tenant's active asset universe by default. Analysts may narrow the cohort with comma-separated ticker overrides.

## Mutually exclusive outcomes

Each asset can be assigned to only one outcome:

- **Strategic Upside**: persistent weakness or distress with modeled recovery potential.
- **Downside Risk**: valuation stretch with corroborating bearish evidence.

An asset that qualifies for both is assigned to the side with the stronger evidence-weighted priority score. Assets qualifying for neither remain excluded; missing data is never treated as zero.

## Evidence policy

The selector requires at least two independent evidence families from valuation/annual financials, EROC technical regime, and Risk/Reward breadth. Canonical quote and fair-value data are required to classify strategic asymmetry.

The current UI exposes bounded ad-hoc selector controls for the DOSM poor threshold and valuation-stretch minimum. These controls change cohort selection only; they do not change the VC, DOSM, EROC, or Risk/Reward algorithms.

Default selector values are a DOSM poor threshold of `5` and valuation-stretch minimum `0%`. DOSM is interpreted strictly: scores below `5` are poor/distressed, `5` is neutral, and scores above `5` are good/resilient. Strategic Upside additionally requires a technical reversal/recovery signal plus corroboration from bullish breadth or positive modeled fair value. The two-family minimum, missing-data safeguards, and mutually exclusive assignment remain fixed.

## UX

The route is `/marketops/next-best-opportunities`, presented as **Strategic Opportunities** in MarketOps navigation. Results support sorting by asset, priority, strategic Risk/Reward, and freshness, plus ticker and minimum-score filters. Selecting a row opens a right-side detail drawer with outcome, priority, evidence families, freshness, and the research-only disclaimer. The tactical `/marketops/opportunities` route is presented as **Review Queue**.

## Interpretation

Low DOSM alone does not imply strategic upside. Strategic upside requires a positive modeled fair-value gap or bullish breadth, a technical reversal/recovery regime, and corroborating evidence. Conversely, downside risk requires a negative fair-value gap plus bearish corroboration. Unresolved or incomplete evidence is displayed as such rather than inferred.

## Dependency direction

The opportunity record is a downstream research artifact. The authoritative flow is:

`algorithms → opportunity record → outcomes / narratives / Signal Assurance`

The opportunity builder consumes persisted algorithm evidence and creates an immutable, reviewable opportunity observation. Outcome materialization and SignalOps/Syncratic narratives may reference that observation, and Signal Assurance may evaluate its matured outcome. Review dispositions are analyst workflow metadata only; they do not feed back into VC, DOSM, EROC, Risk/Reward, or opportunity scoring.

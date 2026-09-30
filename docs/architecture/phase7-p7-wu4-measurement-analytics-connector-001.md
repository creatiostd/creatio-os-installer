# P7-WU4 — Measurement/Analytics Connector Boundary 001

Status: **STRUCTURALLY READY — LIVE BINDING PENDING**

## Scope

This increment introduces the first Phase 7 domain-connector boundary for
measurement and analytics. It freezes a provider-neutral live-query contract,
permission matrix, failure taxonomy and provenance mapping, then binds concrete
transport shapes for the selected GA4 and Meta Ads providers. It does not create
credentials, contact a live service or claim production approval.

## Permission matrix

| Capability | Effect | Authorization | Credential scopes |
| --- | --- | --- | --- |
| `measurement.analytics.read` | `read-only` | Required | `analytics.metrics.read`, optionally `analytics.dimensions.read` |

Publication, spending, destructive operations and canonical-memory writes are
forbidden. The request must name the exact binding, connector, client,
credential reference, capability and authorization evidence. Runtime resolves
credential material only inside a lease callback; public records contain opaque
references only.

## Failure taxonomy

`invalid-request`, `permission-denied`, `binding-unavailable`,
`credential-unavailable`, `timeout`, `rate-limit`, `malformed-response`,
`partial-data`, and `provider-error` are closed categories. The connector makes
one transport call and performs no fallback or automatic retry. Partial
coverage remains partial; missing metrics are never imputed.

## Provenance

Successful output records the exact query, client, dataset, metric identities,
requested and returned windows, granularity, coverage, rows reference, adapter
observer, evidence reference and request correlation. Live output is always
marked `measurement_source: provider-connector` and `live_measurement: true`.

Operator-supplied and frozen datasets continue to use the existing Phase 5/6
non-live path and must remain marked `live_measurement: false`.

## Remaining human checkpoint

Google Analytics 4 and Meta Ads were selected as the first providers. Their
provider-specific request/response transports are implemented, but activation
still requires the GA4 property ID, Meta ad-account ID, explicit Meta API
version and authorized Runtime credential references for each account. Passing
fake-backed contract tests establishes `structurally-ready`, not
`production-approved`.

GA4 uses the official Data API `properties.runReport` read path. Meta Ads uses
the account Insights read path. Both require explicit metric maps, persist rows
behind opaque references, reject missing mappings and expose no credential
material. Meta pagination is refused as partial data instead of being silently
truncated; governed hourly granularity is rejected because the selected
account-level request shape does not provide it.

No external side effect or credential operation was performed by this work.

## Acceptance evidence

The focused P7 connector, credential, provider-adapter and adaptive-binding
regression completed with 52/52 tests passing. `git diff --check` is clean.

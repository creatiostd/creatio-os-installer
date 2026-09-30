# P7-WU4 — Competitive Research Connector 001

Status: **STRUCTURALLY READY — LIVE PROVIDER BINDING PENDING**

## Scope

This increment adds the governed competitive research/source-acquisition
boundary after the measurement connector. It acquires public evidence into an
opaque source set for later freezing, human review and bounded analysis. It
does not contact competitors, access private accounts, publish, spend, promote
canonical memory or claim market completeness.

## Frozen boundary

- capability: `competitive.research.acquire`;
- side effect: `read-only`;
- authorization: required;
- credential scope: `research.public-source.read`;
- source kinds: web page, news, public social, ad library and public registry;
- maximum sources per request: 100;
- coverage: `fulfilled`, `partial` or `empty`;
- execution: one exact binding and one transport call, with no fallback or
  automatic retry;
- output: immutable source-set and source references with connector provenance.

`fulfilled` means that the bounded request was fulfilled. It does not certify
that the market or competitor universe is complete. Empty and partial evidence
remain explicit and cannot become approved analysis or canonical context.

## Acceptance evidence

The focused competitive-research, measurement, connector-registry,
credential-boundary and adaptive-binding regression completed with 50/50 tests
passing. Credential and provider details are redacted, cross-client requests
fail before transport, and `git diff --check` is clean.

No external service, credential or protected side effect was used.

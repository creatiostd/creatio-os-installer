# Agency Adaptive Binding Contract V1

## Purpose

Bind one client instance to the research, measurement, ledger, and destination
requirements of an adaptive-intelligence loop without storing authentication
material in Studio or instance records.

## Record lifecycle

```text
binding.json
  -> verifications/<verification-id>.json (append-only)
  -> optional revocation.json (append-only terminal event)
```

A binding is usable only when its latest verification is `AVAILABLE` and no
revocation exists. A loop is `BOUND` only when available bindings cover every
declared `binding_requirement` in its adaptive-intelligence record.

Requirement coverage is typed and fail-closed:

- research requirement: `research/connector` or
  `manual-capture/manual`;
- measurement requirement: `measure/connector` only;
- publication ledger: `ledger/filesystem` only;
- client-instance destination: `destination/filesystem` only.

An available binding with an incompatible kind or mode cannot claim the
requirement. In particular, manual capture cannot satisfy live measurement.

## Binding record

Each record declares:

- stable binding and loop identities;
- the exact requirement references it satisfies;
- binding kind and mode;
- opaque tool, adapter, connector, or instance destination references;
- bounded scope;
- creator identity and timestamp;
- `credentialMaterialStored: false`.

References are identifiers, not connection strings. Query strings, fragments,
embedded user information, tokens, passwords, API keys, private keys, and
credential payloads are forbidden.

## Verification

Verification records contain `AVAILABLE` or `UNAVAILABLE`, verifier identity,
timestamp, and an opaque evidence reference. They never contain a health-check
response body, access token, or secret configuration.

## Revocation

Revocation is terminal for a binding identity. Rebinding requires a new binding
record with a new identity. Historical binding, verification, and revocation
records remain immutable.

## Authority boundaries

- A binding does not approve a corpus, brief, report, insight, or strategy.
- Availability does not imply benchmark calibration.
- Binding cannot promote context or authorize publication.
- Credentials remain owned by the external connector or host credential store.

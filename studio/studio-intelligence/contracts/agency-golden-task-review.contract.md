# Agency Golden Task Review Contract V1

## Purpose

Define the human review required before a drafted Golden Task may become
`human-reviewed` and participate in profile calibration evidence.

## Review request

A request binds:

- review, task, Service or adaptive-loop, and review-package identities;
- the exact task content fingerprint;
- the closed review-criteria snapshot;
- request timestamp and `PENDING` status.

The fingerprint prevents a decision made against one case version from being
applied to later edited content.

## Closed criteria

Review must evaluate:

1. professional realism;
2. difficulty and discriminating power;
3. evidence and uncertainty design;
4. coverage of evaluation dimensions;
5. observability of expected characteristics;
6. relevance of known failure modes;
7. absence of one-answer or wording leakage;
8. privacy, safety, and client neutrality.

Every criterion requires `PASS`, `REVISE`, or `BLOCK` plus a rationale.

## Decision

The overall verdict is `APPROVE`, `REVISE`, or `BLOCK`.

- `APPROVE` requires every criterion to pass;
- `REVISE` requires at least one criterion needing revision or blocking;
- `BLOCK` records that the case should not progress in its present form.

The decision requires reviewer reference, timestamp, and overall rationale. It
is append-only and cannot be replaced in place.

## Promotion boundary

An approved decision creates a promotion candidate. It does not automatically
edit the Golden Task, registry, evaluation profile, benchmark suite, or
calibration status. Promotion is a separate governed source change that must
verify the same fingerprint.

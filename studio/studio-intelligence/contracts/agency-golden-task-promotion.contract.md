# Agency Golden Task Promotion Contract V1

## Purpose

Define the governed source change that promotes an approved Golden Task from
`drafted` to `human-reviewed` without implying calibration.

## Preconditions

- an append-only review decision exists with `verdict: APPROVE`;
- every closed review criterion is `PASS`;
- `promotion_candidate` is true;
- the decision fingerprint matches the exact pre-promotion task source;
- the reviewer identity and decision timestamp are present;
- no later conflicting review decision exists.

## Promotion record

Promotion writes a durable record containing the decision reference,
pre-promotion fingerprint, promoter identity, timestamp, affected authorities,
and explicit non-effects.

## Allowed source changes

- Golden Task status becomes `human-reviewed`;
- its `human_review` field references the approved decision;
- the Golden Task registry mirrors the same status and reference;
- the review package becomes `promoted`;
- the owning benchmark suite may become `review-ready` when every task in that
  suite is human-reviewed.

## Non-effects

Promotion does not execute a benchmark, approve a Service artifact, change an
evaluation profile to `calibrating`, create calibration evidence, or grant any
publication/canonical-promotion authority.


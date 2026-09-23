# Agency Grader Execution Contract V1

## Purpose

Define the provider-neutral boundary used to execute one assigned non-human
grader or record one explicit human review.

## Non-human request envelope

The immutable request contains only:

- run, task, service, suite, grader, and grader-type identities;
- assigned evaluation dimensions and gates;
- the Golden Task brief and evaluation anchors;
- explicitly referenced, read-only artifact snapshots;
- execution deadline and result contract version.

No write capability, client filesystem root, Creator rationale, hidden execution
chain, provider identity, or human authority token is exposed to the grader.

## Response boundary

The executor returns dimension results, gate results, findings, limitations, and
an evaluation verdict. Execution Control supplies trusted run identity, grader
identity, artifact references, and timestamps; executor output cannot override
them.

Timeouts and execution failures produce a valid `NOT_EVALUATED` result with
failure evidence. They must never silently become `PASS` or disappear from the
run.

## Human-review intake

Human review uses a separate intake function and requires an attestation with
reviewer reference, timestamp, and rationale. A human review result may cite
human-decision records, but it does not itself prove acceptance or authorize a
downstream operation.

## Isolation

- specialist critic identity must differ from Creator identity;
- every grader receives only the explicit artifact snapshots for its assignment;
- graders cannot submit on behalf of another grader;
- non-human execution cannot use the human intake path;
- the boundary remains independent of provider, model, and adapter choice.


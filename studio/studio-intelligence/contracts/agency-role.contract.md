# Agency Role Contract V1

## Purpose

Define professional responsibilities used to compose an agency team without
turning job titles into capabilities or automatically creating agents.

A Role describes **who is accountable for applying capabilities in a Work**.
It references capabilities, context, outputs, and decision responsibilities.
It does not own Methods, Skills, client truth, or human approval authority.

## Required fields

- `id`: stable kebab-case role identity;
- `class`: `leadership`, `strategy`, `creative`, `production`, or `assurance`;
- `mandate`: one bounded professional responsibility;
- `required_capabilities`: non-empty references to the Agency Capability Registry;
- `required_context`: explicit context types required by the role;
- `expected_outputs`: result classes the role may produce;
- `maturity`: `declared` or `agent-backed`;
- `agent_ref`: nullable physical Agent definition reference;
- `may_recommend`: human-decision classes the role may prepare recommendations for;
- `must_not_decide`: human-decision classes the role cannot accept on behalf of a human.

## Maturity

`declared` identifies a role required by the target operating model. It is not
selectable for autonomous execution and must use `agent_ref: null`.

`agent-backed` requires an existing Agent definition at `agent_ref`. This only
proves the role has an execution identity. It does not prove every referenced
capability is realized. Team composition must verify both role backing and
capability maturity.

## Authority rules

- Roles may recommend decisions but never synthesize human acceptance.
- Assurance roles must remain independent from the artifact Creator for the
  evaluation they perform.
- Leadership roles coordinate; they do not become super-agents with universal
  capability or unbounded authority.
- A role does not own a Capability because an Agent references it.
- Provider/model selection is outside role identity.


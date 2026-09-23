# Agency Capability Contract V1

## Purpose

Define the provider-neutral competence map of the Creatio agency. A capability
states **what the agency is able to do**. It is not an Agent persona, a Skill,
a Method, a Vertical, a tool, or a promise inferred from model intelligence.

## Required capability fields

- `id`: stable kebab-case identity;
- `family`: one member of the registry's closed family set;
- `definition`: concrete professional outcome, not a role description;
- `maturity`: `declared` or `realized`;
- `method_refs`: Studio method references;
- `skill_refs`: executable Studio skill references;
- `evaluation_dimensions`: dimensions used to judge professional quality;
- `human_decisions`: decision classes that remain human-authoritative.

## Maturity

`declared` means the capability is part of the target agency model but is not
yet executable. It must not be selected as available execution capacity.

`realized` means at least one executable Skill exists at every declared
`skill_ref`. A realized capability must also define evaluation dimensions and
must not depend on a provider or model identity.

Maturity is evidence-based. An Agent declaration, prompt, model name, or tool
availability cannot promote a capability from `declared` to `realized`.

## Composition boundaries

- A Method explains the discipline and reasoning behind work.
- A Skill implements a bounded procedure that realizes a capability.
- An Agent may exercise capabilities but does not own their definition.
- A Vertical composes capabilities for a recurring domain workflow.
- A Service composes capabilities into a client-facing outcome.
- A Tool executes actions but is not professional competence.

## Service fields

- `id`: stable kebab-case identity;
- `outcome`: client-facing outcome;
- `required_capabilities`: non-empty capability references;
- `optional_capabilities`: additional capability references;
- `human_decisions`: decision classes required by the service.

Every referenced capability must exist in the same registry. A service may
reference declared capabilities for roadmap visibility, but it is executable
only when all required capabilities are realized.

## Human decision classes

The V1 closed set is:

- `direction`
- `commitment`
- `taste`
- `risk`
- `canonical-promotion`
- `publication`

Agents may prepare evidence and recommendations for these decisions. They may
not synthesize acceptance on behalf of the human authority.

## Explicit prohibitions

- no provider or model identity in capability definitions;
- no capability realization based only on an Agent title;
- no hidden Skill or Method embedded in the registry;
- no client data;
- no implicit Vertical, adapter, or executor selection;
- no automatic human-decision acceptance;
- no fixed pipeline requiring every capability to run.


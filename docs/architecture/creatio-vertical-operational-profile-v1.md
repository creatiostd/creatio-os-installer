# Creatio Operational Vertical Profile V1

## Foundation != Profile

- **W4 Foundation Vertical Manifest** (`Platform-core/public/contracts/vertical-manifest.contract.js`): generic, minimal contract requiring only `vertical_id`, `vertical_version`, `capabilities`, `compatibility`. `extension_surface` optional at Foundation level.
- **Creatio Operational Vertical Profile V1**: stricter authoring profile layered ABOVE W4. Does NOT replace W4. A W4-valid package remains installable by W13; this profile is an additional validation layer for operational vertical authoring.

## Required Operational Surfaces

A profile-valid operational vertical must provide inside its package:

- `manifest.creatio-vertical.json`
- `extension_surface.blueprint`
- `extension_surface.state_machine`
- `extension_surface.workflow`
- `extension_surface.contracts`
- `extension_surface.bindings`
- `physical bindings/*.binding.yaml`

Optional:
- `extension_surface.registries`
- manifest adapters
- other domain-specific extensions permitted by W4

## Ownership Rules (preserved)

- Studio owns reusable methodology / Skills / Agents / Standards / Methods.
- Vertical owns Blueprint / State Machine / Workflow / domain Contracts / Vertical→Studio Bindings / optional Registries.
- Vertical may consume Platform Core PUBLIC.
- Vertical must not depend on `platform-core/internal`.
- Vertical Product Source is not Managed Snapshot.
- Managed Snapshot is not Runtime.
- Vertical must not directly mutate canonical Context.
- Provider/model selection is not Vertical authority.
- Concrete runtime execution is not Vertical authority.

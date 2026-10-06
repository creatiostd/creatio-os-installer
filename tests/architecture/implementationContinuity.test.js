import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import yaml from 'js-yaml';

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

test('implementation continuity control preserves provider and authority boundaries', async () => {
  const control = yaml.load(await read('docs/architecture/creatio-implementation-control.yaml'));

  assert.equal(control.control_id, 'creatio-implementation-control-v1');
  assert.equal(control.source_of_truth.runtime_state_authoritative, false);
  assert.equal(control.vscode_policy.separate_profiles_required, false);
  assert.equal(control.vscode_policy.current_selector_preserved, true);
  assert.equal(control.provider_switch_policy.mode, 'explicit-manual');
  assert.equal(control.provider_switch_policy.automatic_fallback_allowed, false);
  assert.equal(control.provider_switch_policy.desktop_configuration_must_remain_unchanged, true);
  assert.equal(control.provider_switch_policy.global_shell_provider_variables_allowed, false);
  assert.equal(control.provider_switch_policy.same_inflight_mutation_may_be_retried_automatically, false);
  assert.equal(control.execution_surfaces.codex_desktop.provider_policy, 'native-only');
  assert.equal(control.execution_surfaces.claude_desktop.provider_policy, 'native-only');
  assert.equal(control.current_checkpoint.phase, 10);
  assert.equal(control.current_checkpoint.owner, 'workspace-owner');
  assert.equal(control.current_checkpoint.checkpoint, 'P10-PROD3');
  assert.equal(control.current_checkpoint.status, 'production-approved-awaiting-controlled-activation');
  assert.equal(control.current_checkpoint.production_readiness_closure.final_human_decision_recorded, true);
  assert.equal(control.current_checkpoint.production_readiness_closure.final_decision, 'APPROVE_PRODUCTION');
  assert.equal(control.current_checkpoint.production_readiness_closure.production_approval_granted, true);
  assert.equal(control.current_checkpoint.production_readiness_closure.live_external_side_effects_allowed, false);
  assert.equal(control.current_checkpoint.production_readiness_closure.connector_production_approval_change_allowed, false);
  assert.equal(control.next_safe_action.type, 'scoped-production-activation-planning');
  assert.equal(control.next_safe_action.automatic_execution_allowed, false);
});

test('Codex and Claude adapters point to the same canonical control', async () => {
  const [agents, claude, continuity] = await Promise.all([
    read('AGENTS.md'),
    read('CLAUDE.md'),
    read('docs/architecture/creatio-implementation-continuity-v1.md'),
  ]);

  for (const source of [agents, claude]) {
    assert.match(source, /docs\/architecture\/creatio-implementation-control\.yaml/);
    assert.match(source, /docs\/architecture\/creatio-implementation-continuity-v1\.md/);
    assert.match(source, /Separate VS Code profiles are not\s+required/);
  }

  assert.match(continuity, /Automatic fallback is prohibited/);
  assert.match(continuity, /`\.ai-loop\/` is intentionally ignored by Git/);
});

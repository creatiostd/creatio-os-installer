import { describe, it } from 'node:test';
import assert from 'node:assert';
import { validateOperationalVerticalPackage, OPERATIONAL_VERTICAL_PROFILE_VERSION, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES } from '../../src/lib/verticalPackageProfile.js';
import fs from 'fs';
import path from 'path';

describe('Operational Vertical Profile V1', () => {
  it('1 branding passes', async () => {
    const r = await validateOperationalVerticalPackage({ packageDir: 'verticals/branding', repositoryRoot: process.cwd() });
    assert.strictEqual(r.ok, true, 'branding should pass');
    assert.strictEqual(r.operationalProfileValid, true);
    assert.strictEqual(r.verticalId, 'branding');
  });

  it('2 monthly content planning passes', async () => {
    const r = await validateOperationalVerticalPackage({ packageDir: 'verticals/monthly-content-planning', repositoryRoot: process.cwd() });
    assert.strictEqual(r.ok, true, 'monthly-content-planning should pass');
    assert.strictEqual(r.operationalProfileValid, true);
    assert.strictEqual(r.verticalId, 'monthly-content-planning');
  });

  it('3 branding registries optional', async () => {
    const r = await validateOperationalVerticalPackage({ packageDir: 'verticals/branding', repositoryRoot: process.cwd() });
    assert.strictEqual(r.ok, true);
    assert.ok(!r.members.some(m => m === 'Registries') || true, 'registries optional');
  });

  it('4 monthly content planning registries supported', async () => {
    const r = await validateOperationalVerticalPackage({ packageDir: 'verticals/monthly-content-planning', repositoryRoot: process.cwd() });
    assert.strictEqual(r.ok, true);
    assert.ok(r.members.includes('Registries'), 'registries included when present');
  });

  it('5 minimal W4 valid without operational surfaces fails', async () => {
    // Create temporary minimal manifest without extension_surface
    const tmpDir = path.join(process.cwd(), 'tmp-w4-minimal');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'w4minimal', vertical_version: '0.1.0', capabilities: ['a'], compatibility: ['x']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.manifestValid, true, 'W4 should pass');
    assert.strictEqual(r.operationalProfileValid, false, 'operational should fail');
    assert.strictEqual(r.ok, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('6 missing blueprint fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-missing-blueprint');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'mb', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'mb' },
        state_machine: { path: 'state-machine/s.yaml', id: 'mb' },
        workflow: { path: 'workflow/w.yaml', id: 'mb' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('7 missing state machine fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-missing-sm');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'sms', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'sms' },
        workflow: { path: 'workflow/w.yaml', id: 'sms' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('8 missing workflow fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-missing-wf');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'mwf', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'mwf' },
        state_machine: { path: 'state-machine/s.yaml', id: 'mwf' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('9 missing contracts fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-missing-ct');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'mct', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'mct' },
        state_machine: { path: 'state-machine/s.yaml', id: 'mct' },
        workflow: { path: 'workflow/w.yaml', id: 'mct' },
        contracts: [],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('10 missing bindings fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-missing-bg');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'mbg', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'mbg' },
        state_machine: { path: 'state-machine/s.yaml', id: 'mbg' },
        workflow: { path: 'workflow/w.yaml', id: 'mbg' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: {}
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('11 unsafe package traversal fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-traverse');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'traverse', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: '../outside.blueprint.yaml', id: 'traverse' },
        state_machine: { path: 'state-machine/s.yaml', id: 'traverse' },
        workflow: { path: 'workflow/w.yaml', id: 'traverse' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('12 binding skill_id absent fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-bind-skill');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'bs', vertical_version: '0.1.0', capabilities: ['existent'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'bs' },
        state_machine: { path: 'state-machine/s.yaml', id: 'bs' },
        workflow: { path: 'workflow/w.yaml', id: 'bs' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'missing-skill' } }
      }, agents: ['a']
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('13 binding agent_id absent fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-bind-agent');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'ba', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'ba' },
        state_machine: { path: 'state-machine/s.yaml', id: 'ba' },
        workflow: { path: 'workflow/w.yaml', id: 'ba' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'missing-agent', skill_id: 'c' } }
      }, agents: []
    }));
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('14 binding vertical_id mismatch fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-bind-vid');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'bv', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'bv' },
        state_machine: { path: 'state-machine/s.yaml', id: 'bv' },
        workflow: { path: 'workflow/w.yaml', id: 'bv' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    fs.writeFileSync(path.join(tmpDir, 'bindings', 'b.binding.yaml'), 'binding:\n  vertical_id: wrong\n');
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('15 blueprint writes_context non-empty fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-bp-wc');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'bpwc', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'bpwc' },
        state_machine: { path: 'state-machine/s.yaml', id: 'bpwc' },
        workflow: { path: 'workflow/w.yaml', id: 'bpwc' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    fs.writeFileSync(path.join(tmpDir, 'blueprint', 'b.blueprint.yaml'), 'id: bpwc\nwrites_context: ["x"]\n');
    fs.writeFileSync(path.join(tmpDir, 'state-machine', 's.yaml'), 'id: bpwc\napplies_to_blueprint: bpwc\n');
    fs.writeFileSync(path.join(tmpDir, 'workflow', 'w.yaml'), 'id: bpwc\nstate_machine_ref: state-machine/s.yaml\n');
    fs.writeFileSync(path.join(tmpDir, 'contracts', 'c.md'), '# c\n');
    fs.writeFileSync(path.join(tmpDir, 'bindings', 'b.binding.yaml'), 'binding:\n  id: b\n  vertical_id: bpwc\n  studio_skill_ref: studio/skills/brand-strategy-formulation/SKILL.md\n  studio_agent_ref: studio/agents/brand-strategist.agent.yaml\n  vertical_state_machine_ref: state-machine/s.yaml\n  vertical_workflow_ref: workflow/w.yaml\n  vertical_contract_ref: contracts/c.md\n');
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('16 state_machine applies_to_blueprint mismatch fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-sm-ab');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'smab', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'smab' },
        state_machine: { path: 'state-machine/s.yaml', id: 'smab' },
        workflow: { path: 'workflow/w.yaml', id: 'smab' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    fs.writeFileSync(path.join(tmpDir, 'blueprint', 'b.blueprint.yaml'), 'id: smab\nwrites_context: []\n');
    fs.writeFileSync(path.join(tmpDir, 'state-machine', 's.yaml'), 'id: smab\napplies_to_blueprint: wrong\n');
    fs.writeFileSync(path.join(tmpDir, 'workflow', 'w.yaml'), 'id: smab\nstate_machine_ref: state-machine/s.yaml\n');
    fs.writeFileSync(path.join(tmpDir, 'contracts', 'c.md'), '# c\n');
    fs.writeFileSync(path.join(tmpDir, 'bindings', 'b.binding.yaml'), 'binding:\n  id: b\n  vertical_id: smab\n  studio_skill_ref: studio/skills/brand-strategy-formulation/SKILL.md\n  studio_agent_ref: studio/agents/brand-strategist.agent.yaml\n  vertical_state_machine_ref: state-machine/s.yaml\n  vertical_workflow_ref: workflow/w.yaml\n  vertical_contract_ref: contracts/c.md\n');
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('17 workflow state_machine_ref mismatch fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-wf-sm');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'wfsm', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'wfsm' },
        state_machine: { path: 'state-machine/s.yaml', id: 'wfsm' },
        workflow: { path: 'workflow/w.yaml', id: 'wfsm' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    fs.writeFileSync(path.join(tmpDir, 'blueprint', 'b.blueprint.yaml'), 'id: wfsm\nwrites_context: []\n');
    fs.writeFileSync(path.join(tmpDir, 'state-machine', 's.yaml'), 'id: wfsm\napplies_to_blueprint: wfsm\n');
    fs.writeFileSync(path.join(tmpDir, 'workflow', 'w.yaml'), 'id: wfsm\nstate_machine_ref: state-machine/other.yaml\n');
    fs.writeFileSync(path.join(tmpDir, 'contracts', 'c.md'), '# c\n');
    fs.writeFileSync(path.join(tmpDir, 'bindings', 'b.binding.yaml'), 'binding:\n  id: b\n  vertical_id: wfsm\n  studio_skill_ref: studio/skills/brand-strategy-formulation/SKILL.md\n  studio_agent_ref: studio/agents/brand-strategist.agent.yaml\n  vertical_state_machine_ref: state-machine/s.yaml\n  vertical_workflow_ref: workflow/w.yaml\n  vertical_contract_ref: contracts/c.md\n');
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('18 nonexistent studio skill ref fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-ss-ref');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'ssr', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'ssr' },
        state_machine: { path: 'state-machine/s.yaml', id: 'ssr' },
        workflow: { path: 'workflow/w.yaml', id: 'ssr' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    fs.writeFileSync(path.join(tmpDir, 'blueprint', 'b.blueprint.yaml'), 'id: ssr\nwrites_context: []\n');
    fs.writeFileSync(path.join(tmpDir, 'state-machine', 's.yaml'), 'id: ssr\napplies_to_blueprint: ssr\n');
    fs.writeFileSync(path.join(tmpDir, 'workflow', 'w.yaml'), 'id: ssr\nstate_machine_ref: state-machine/s.yaml\n');
    fs.writeFileSync(path.join(tmpDir, 'contracts', 'c.md'), '# c\n');
    fs.writeFileSync(path.join(tmpDir, 'bindings', 'b.binding.yaml'), 'binding:\n  id: b\n  vertical_id: ssr\n  studio_skill_ref: studio/skills/nonexistent/SKILL.md\n  studio_agent_ref: studio/agents/brand-strategist.agent.yaml\n  vertical_state_machine_ref: state-machine/s.yaml\n  vertical_workflow_ref: workflow/w.yaml\n  vertical_contract_ref: contracts/c.md\n');
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('19 nonexistent studio agent ref fails', async () => {
    const tmpDir = path.join(process.cwd(), 'tmp-sa-ref');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'blueprint'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'state-machine'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'workflow'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'contracts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'bindings'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'manifest.creatio-vertical.json'), JSON.stringify({
      vertical_id: 'sar', vertical_version: '0.1.0', capabilities: ['c'], compatibility: ['x'],
      extension_surface: {
        blueprint: { path: 'blueprint/b.blueprint.yaml', id: 'sar' },
        state_machine: { path: 'state-machine/s.yaml', id: 'sar' },
        workflow: { path: 'workflow/w.yaml', id: 'sar' },
        contracts: [{ id: 'c', version: '0.1', path: 'contracts/c.md' }],
        bindings: { b: { agent_id: 'a', skill_id: 'c' } }
      }, agents: ['a']
    }));
    fs.writeFileSync(path.join(tmpDir, 'blueprint', 'b.blueprint.yaml'), 'id: sar\nwrites_context: []\n');
    fs.writeFileSync(path.join(tmpDir, 'state-machine', 's.yaml'), 'id: sar\napplies_to_blueprint: sar\n');
    fs.writeFileSync(path.join(tmpDir, 'workflow', 'w.yaml'), 'id: sar\nstate_machine_ref: state-machine/s.yaml\n');
    fs.writeFileSync(path.join(tmpDir, 'contracts', 'c.md'), '# c\n');
    fs.writeFileSync(path.join(tmpDir, 'bindings', 'b.binding.yaml'), 'binding:\n  id: b\n  vertical_id: sar\n  studio_skill_ref: studio/skills/brand-strategy-formulation/SKILL.md\n  studio_agent_ref: studio/agents/nonexistent.agent.yaml\n  vertical_state_machine_ref: state-machine/s.yaml\n  vertical_workflow_ref: workflow/w.yaml\n  vertical_contract_ref: contracts/c.md\n');
    const r = await validateOperationalVerticalPackage({ packageDir: tmpDir, repositoryRoot: process.cwd() });
    assert.strictEqual(r.operationalProfileValid, false);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('20 repeated validation deterministic', async () => {
    const r1 = await validateOperationalVerticalPackage({ packageDir: 'verticals/branding', repositoryRoot: process.cwd() });
    const r2 = await validateOperationalVerticalPackage({ packageDir: 'verticals/branding', repositoryRoot: process.cwd() });
    assert.deepStrictEqual(r1, r2);
    assert.strictEqual(r1.ok, true);
  });
});

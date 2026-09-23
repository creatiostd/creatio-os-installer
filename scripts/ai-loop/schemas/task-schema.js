/**
 * Schema for current-task.json contract.
 */

const REQUIRED_FIELDS = [
  'id',
  'title',
  'scope',
  'allowedPaths',
  'forbiddenPaths',
  'status',
];

/**
 * Validate a single testGate.commands entry. Trusted config only — never
 * Creator prose. Each entry must be either a non-empty command string, or
 * an object shaped { command: non-empty string, args?: array of strings }.
 */
function validateTestGateCommandEntry(entry, index, errors) {
  if (typeof entry === 'string') {
    if (entry.trim().length === 0) {
      errors.push(`scope.testGate.commands[${index}] must be a non-empty command string`);
    }
    return;
  }
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    if (typeof entry.command !== 'string' || entry.command.trim().length === 0) {
      errors.push(`scope.testGate.commands[${index}].command must be a non-empty string`);
    }
    if ('args' in entry && !(Array.isArray(entry.args) && entry.args.every((a) => typeof a === 'string'))) {
      errors.push(`scope.testGate.commands[${index}].args must be an array of strings`);
    }
    return;
  }
  errors.push(`scope.testGate.commands[${index}] must be a command string or { command, args? } object`);
}

/**
 * Validate scope.testGate, when present, against the trusted-config
 * contract. Malformed trusted configuration must fail closed rather than
 * silently degrading to an unguarded/optional gate.
 * Returns an array of error strings (empty when valid or absent).
 */
export function validateTestGate(testGate) {
  const errors = [];

  if (testGate === undefined || testGate === null) {
    return errors;
  }

  if (typeof testGate !== 'object' || Array.isArray(testGate)) {
    errors.push('scope.testGate must be an object');
    return errors;
  }

  if (typeof testGate.required !== 'boolean') {
    errors.push('scope.testGate.required must be boolean');
  }
  const required = testGate.required === true;

  if ('commands' in testGate) {
    if (!Array.isArray(testGate.commands)) {
      errors.push('scope.testGate.commands must be an array when supplied');
    } else {
      if (required && testGate.commands.length === 0) {
        errors.push('scope.testGate.commands must be non-empty when required is true');
      }
      testGate.commands.forEach((entry, i) => validateTestGateCommandEntry(entry, i, errors));
    }
  } else if (required) {
    errors.push('scope.testGate.commands must be non-empty when required is true');
  }

  return errors;
}

/**
 * Validate a task object has required fields.
 * Returns { valid, errors }.
 */
export function validateTask(task) {
  const errors = [];

  if (!task || typeof task !== 'object') {
    return { valid: false, errors: ['Task must be a non-null object'] };
  }

  for (const field of REQUIRED_FIELDS) {
    if (!(field in task)) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  if (Array.isArray(task.allowedPaths) && task.allowedPaths.length === 0) {
    errors.push('allowedPaths cannot be empty');
  }

  if (Array.isArray(task.forbiddenPaths) && task.forbiddenPaths.length === 0) {
    errors.push('forbiddenPaths cannot be empty');
  }

  if ('humanGateRequired' in task && typeof task.humanGateRequired !== 'boolean') {
    errors.push('humanGateRequired must be boolean');
  }

  if (task.scope && typeof task.scope === 'object' && 'mutationPolicy' in task.scope) {
    if (!['required', 'optional', 'forbidden'].includes(task.scope.mutationPolicy)) {
      errors.push('scope.mutationPolicy must be one of: required, optional, forbidden');
    }
  }

  if (task.scope && typeof task.scope === 'object' && 'testGate' in task.scope) {
    errors.push(...validateTestGate(task.scope.testGate));
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Check if a path is forbidden by the task.
 */
export function isPathForbidden(task, path) {
  if (!Array.isArray(task.forbiddenPaths)) return false;
  return task.forbiddenPaths.some((fp) => path.startsWith(fp));
}

/**
 * Determine whether a relative path is within allowedPaths (or under a permitted root).
 */
export function isWithinAllowedPaths(task, path) {
  const allowed = Array.isArray(task.allowedPaths) ? task.allowedPaths : [];
  if (allowed.length === 0) return false;
  // Hard containment: exact match OR true child (prefix + '/')
  return allowed.some((ap) => {
    if (path === ap) return true;
    const apPrefix = ap.endsWith('/') ? ap.slice(0, -1) : ap;
    const childPrefix = apPrefix + '/';
    return path.startsWith(childPrefix);
  });
}

/**
 * Validate required artifacts contract.
 * Returns { valid, errors, stale, missing, empty, traversal, outsideAllowed }.
 */
export function validateRequiredArtifacts(task, artifacts, currentRunProof) {
  const errors = [];
  const required = (task.scope && Array.isArray(task.scope.requiredArtifacts)) ? task.scope.requiredArtifacts : [];
  if (!required || required.length === 0) {
    return { valid: true, errors: [], missing: [], empty: [], stale: false, traversal: false, outsideAllowed: false };
  }
  // Compatibility: must be within allowedPaths
  const allowed = Array.isArray(task.allowedPaths) ? task.allowedPaths : [];
  for (const art of required) {
    if (typeof art !== 'string' || art.length === 0) {
      errors.push('Required artifact path must be non-empty string');
      continue;
    }
    // Reject absolute / traversal escaping repo
    if (art.startsWith('/') || art.includes('..')) {
      errors.push(`Artifact traversal rejected: ${art}`);
      continue;
    }
    if (!isWithinAllowedPaths({ allowedPaths: allowed }, art)) {
      errors.push(`Artifact outside allowedPaths: ${art}`);
      continue;
    }
    // Directory does not satisfy file requirement
    const info = artifacts && artifacts[art] ? artifacts[art] : null;
    if (!info || info.exists === false || info.exists == null) {
      errors.push(`Required artifact missing: ${art}`);
      continue;
    }
    if (info.isDirectory) {
      errors.push(`Required artifact is directory, needs file: ${art}`);
      continue;
    }
    if (!info.exists || info.size === 0 || (info.content || '').trim().length === 0) {
      errors.push(`Required artifact empty: ${art}`);
      continue;
    }
    // Must belong to CURRENT execution, not merely pre-existing
    if (!currentRunProof || !currentRunProof[art] || !currentRunProof[art].currentIteration) {
      errors.push(`Required artifact stale: ${art}`);
      continue;
    }
  }
  return { valid: errors.length === 0, errors, missing: [], empty: [], stale: false, traversal: false, outsideAllowed: false };
}

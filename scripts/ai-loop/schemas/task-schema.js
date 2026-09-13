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

  return { valid: errors.length === 0, errors };
}

/**
 * Check if a path is forbidden by the task.
 */
export function isPathForbidden(task, path) {
  if (!Array.isArray(task.forbiddenPaths)) return false;
  return task.forbiddenPaths.some((fp) => path.startsWith(fp));
}

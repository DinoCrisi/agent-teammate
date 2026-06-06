/**
 * Error types raised by the `skills` module.
 *
 * `SkillLoadError` mirrors the contract described in design.md
 * §Error Handling and Requirement 9.7: every load failure carries the
 * offending path so callers can surface it to the user verbatim.
 */

/**
 * Thrown when a skill folder cannot be loaded — either because it lacks
 * a `SKILL.md`, or because the YAML frontmatter is missing required
 * keys, or because the frontmatter is otherwise malformed.
 *
 * Validates: Requirements 9.7
 */
export class SkillLoadError extends Error {
  /** Filesystem path that triggered the failure. */
  public readonly path: string;

  public constructor(message: string, path: string) {
    super(`${message} (at '${path}')`);
    this.name = 'SkillLoadError';
    this.path = path;
  }
}

/**
 * Public API for the `configuration` module.
 *
 * Persona, API, Skill, and Plugin configuration storage and
 * (de)serialization.
 */

export {
  createConfigStore,
  deserialize,
  serialize,
  type ConfigStore,
  type CreateConfigStoreOptions,
  type FileSystemPort,
} from './store';
export { SchemaValidationError } from './schema';

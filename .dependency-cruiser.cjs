/**
 * dependency-cruiser configuration.
 *
 * Enforces Requirements 11.3: among the six top-level modules
 * (orchestration, visualization, configuration, message-bus, adapters, skills),
 * only `message-bus` is allowed as a hub. Any direct edge between two other
 * modules is forbidden — they must communicate through the bus.
 */
const peerModules = [
  'orchestration',
  'visualization',
  'configuration',
  'adapters',
  'skills'
];

/**
 * Build forbidden rules of the shape:
 *   from: src/<A>/...   to: src/<B>/...
 * for every ordered pair (A, B) with A != B in `peerModules`.
 */
const peerForbiddenRules = [];
for (const from of peerModules) {
  for (const to of peerModules) {
    if (from === to) continue;
    peerForbiddenRules.push({
      name: `no-direct-${from}-to-${to}`,
      severity: 'error',
      comment:
        'Modules other than message-bus must not import each other directly. ' +
        'Use the message bus to communicate (Requirements 11.3).',
      from: { path: `^src/${from}/` },
      to: { path: `^src/${to}/` }
    });
  }
}

module.exports = {
  forbidden: [
    ...peerForbiddenRules,
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies are forbidden.',
      from: {},
      to: { circular: true }
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      comment: 'Orphan modules indicate dead code.',
      from: { orphan: true, pathNot: '\\.(d\\.ts|test\\.ts|spec\\.ts)$' },
      to: {}
    }
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default']
    },
    reporterOptions: {
      dot: { theme: { graph: { rankdir: 'LR' } } }
    }
  }
};

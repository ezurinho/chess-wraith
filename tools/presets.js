'use strict';

// Preset docs and validation shared by the repo agent check, its sync action
// and the tests. The source of truth is src/10-config.js: PRESET_FEATURES is
// the real feature list and PRESETS are the one-click presets. This tool reads
// both fragments the same way the userscript does, then renders the table in
// docs/PRESETS.md from them. A preset that names a feature outside the real
// list is a problem, and a stale docs table is a failed check.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const START = '<!-- presets:start -->';
const END = '<!-- presets:end -->';

function loadPresetConfig(root) {
  const configFile = path.join(root, 'src', '10-config.js');
  const utilsFile = path.join(root, 'src', '20-utils.js');
  const config = fs.readFileSync(configFile, 'utf8');
  const utils = fs.readFileSync(utilsFile, 'utf8');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(`${config}\n${utils}\nthis.__preset = {
    CONFIG, PRESETS, PRESET_FEATURES, PROFILE,
    presetById, presetSettings, presetProblems, presetMatch,
    presetValueText, presetFeatureSetting, presetFeatureShown
  };`, sandbox, { filename: configFile, timeout: 3000 });
  return sandbox.__preset;
}

function presetProblems(root) {
  let loaded;
  try {
    loaded = loadPresetConfig(root);
  } catch (error) {
    return { problems: [`could not read src/10-config.js: ${(error && error.message) || error}`], loaded: null };
  }
  let problems;
  try {
    problems = loaded.presetProblems(loaded.CONFIG, loaded.PRESETS, loaded.PRESET_FEATURES);
  } catch (error) {
    problems = [`preset validation failed: ${(error && error.message) || error}`];
  }
  return { problems, loaded };
}

function presetFeatureRange(feature) {
  if (feature.kind === 'bool') return 'on / off';
  return `${feature.min}..${feature.max}`;
}

function presetMatrix(loaded) {
  const features = loaded.PRESET_FEATURES;
  const presets = loaded.PRESETS;
  const lines = [];
  lines.push('### Presets');
  lines.push('');
  lines.push('| Preset | What it does |');
  lines.push('| --- | --- |');
  for (const preset of presets) {
    lines.push(`| \`${preset.id}\` | ${preset.blurb || ''} |`);
  }
  lines.push('');
  lines.push('### Feature matrix');
  lines.push('');
  lines.push(`| Feature | Setting | Range | Default | ${presets.map((preset) => `\`${preset.id}\``).join(' | ')} |`);
  lines.push(`| --- | --- | --- | --- | ${presets.map(() => '---').join(' | ')} |`);
  for (const feature of features) {
    const setting = loaded.presetFeatureSetting(feature);
    const shownDefault = loaded.presetFeatureShown(feature, loaded.CONFIG[setting]);
    const cells = presets.map((preset) => {
      const value = loaded.presetSettings(preset.id)[setting];
      return loaded.presetValueText(feature, loaded.presetFeatureShown(feature, value));
    });
    const settingText = feature.invert ? `\`${setting}\` (shown inverted)` : `\`${setting}\``;
    lines.push(`| ${feature.label} | ${settingText} | ${presetFeatureRange(feature)} | ${loaded.presetValueText(feature, shownDefault)} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

function presetDocsBlock(root) {
  const { problems, loaded } = presetProblems(root);
  if (problems.length || !loaded) return { ok: false, problems: problems.length ? problems : ['preset config is missing'] };
  return { ok: true, block: presetMatrix(loaded), loaded };
}

function presetDocsPage(block) {
  return [
    '# Presets',
    '',
    'CHESS WRAITH ships ready-to-use presets for its real settings. Pick one in',
    'Tune, under Presets: the choice is saved with the rest of the settings and',
    'the active preset comes back on reload. Editing a setting by hand switches',
    'the label to `custom`. Saved settings can also start from a preset with',
    '`{"preset":"blitz"}`; explicit keys next to it still win.',
    '',
    'These tables are generated from `PRESET_FEATURES` and `PRESETS` in',
    '`src/10-config.js`. A preset may only set features from the real feature',
    'list; the tests and the repo agent check (`preset_features`) fail if a',
    'preset names a feature that does not exist or if this table is stale. The',
    '`sync the preset docs` action (`sync_preset_docs`) rewrites the block.',
    '',
    START,
    block,
    END,
    ''
  ].join('\n');
}

function syncPresetDocs(root, options = {}) {
  const built = presetDocsBlock(root);
  if (!built.ok) {
    return { ok: false, changed: false, detail: `preset problem: ${built.problems[0]}${built.problems.length > 1 ? ` (+${built.problems.length - 1} more)` : ''}` };
  }
  const file = path.join(root, 'docs', 'PRESETS.md');
  const exists = fs.existsSync(file);
  const before = exists ? fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n') : '';
  let next;
  let created = false;
  if (exists && before.includes(START) && before.includes(END)) {
    const start = before.indexOf(START);
    const end = before.indexOf(END, start);
    next = `${before.slice(0, start + START.length)}\n${built.block}\n${before.slice(end)}`;
  } else {
    created = true;
    next = presetDocsPage(built.block);
  }
  if (!created && next === before) {
    return { ok: true, changed: false, detail: 'docs/PRESETS.md already matches the presets' };
  }
  if (options.dryRun) {
    return {
      ok: true,
      changed: true,
      detail: created ? 'would create docs/PRESETS.md with the preset table' : 'would update the preset table in docs/PRESETS.md'
    };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next);
  return {
    ok: true,
    changed: true,
    detail: created ? 'created docs/PRESETS.md with the preset table' : 'updated the preset table in docs/PRESETS.md'
  };
}

function checkPresetDocs(root) {
  const { problems, loaded } = presetProblems(root);
  if (problems.length || !loaded) {
    const first = problems.length ? problems[0] : 'preset config is missing';
    return {
      name: 'preset_features',
      ok: false,
      detail: `preset problem: ${first}${problems.length > 1 ? ` (+${problems.length - 1} more)` : ''}`
    };
  }
  const file = path.join(root, 'docs', 'PRESETS.md');
  if (!fs.existsSync(file)) {
    return { name: 'preset_features', ok: false, detail: 'docs/PRESETS.md is missing' };
  }
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
  const start = text.indexOf(START);
  const end = start >= 0 ? text.indexOf(END, start) : -1;
  if (start < 0 || end < 0) {
    return { name: 'preset_features', ok: false, detail: 'docs/PRESETS.md has no preset table markers' };
  }
  const current = text.slice(start + START.length, end).trim();
  const expected = presetMatrix(loaded).trim();
  if (current !== expected) {
    return { name: 'preset_features', ok: false, detail: 'docs/PRESETS.md is stale: the preset table does not match the presets' };
  }
  return {
    name: 'preset_features',
    ok: true,
    detail: `${loaded.PRESETS.length} presets match the real settings and docs/PRESETS.md`
  };
}

module.exports = {
  START,
  END,
  loadPresetConfig,
  presetProblems,
  presetMatrix,
  presetDocsBlock,
  presetDocsPage,
  syncPresetDocs,
  checkPresetDocs
};

const fs = require('node:fs');
const path = require('node:path');

const cmakeFile = path.join(
  __dirname,
  '..',
  'node_modules',
  'expo-modules-core',
  'android',
  'cmake',
  'worklets.cmake',
);

if (!fs.existsSync(cmakeFile)) {
  process.exit(0);
}

const source = fs.readFileSync(cmakeFile, 'utf8');
if (source.includes('WORKLETS_STABLE_API_TARGET')) {
  process.exit(0);
}

fs.appendFileSync(
  cmakeFile,
  '\n# Expo Modules Core uses the Worklets C++ stable API.\n' +
    'target_compile_definitions(expo-modules-worklets PRIVATE "WORKLETS_STABLE_API_TARGET=\\\"0.14.0\\\"")\n',
);

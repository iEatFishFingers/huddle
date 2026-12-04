// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.test-build/*', 'sync-service/dist/*', 'sync-service/node_modules/*', 'link-service/dist/*', 'link-service/node_modules/*'],
  },
]);

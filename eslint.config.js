// ESLint flat config — ساختار یافته بر اساس eslint-config-expo
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'node_modules/*', 'archive/*', 'image-search/*'],
  },
]);

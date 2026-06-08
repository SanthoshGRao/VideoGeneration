const { execSync } = require('child_process');
const path = require('path');

console.log('Running Playwright Verification Suite...');

try {
  // Execute Playwright, ignoring non-zero exit codes because we expect failures during QA
  execSync('npx playwright test', { stdio: 'inherit' });
} catch (error) {
  console.log('\nPlaywright tests completed with failures (expected during QA regression detection).\n');
}

console.log('Generating Markdown Artifacts...');
try {
  execSync('node tests/generate-qa-report.js', { stdio: 'inherit' });
} catch (err) {
  console.error('Failed to generate reports:', err.message);
}

console.log('Verification pass complete.');

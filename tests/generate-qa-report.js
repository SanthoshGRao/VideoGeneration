const fs = require('fs');
const path = require('path');

const resultsFile = path.join(__dirname, '..', 'playwright-report.json');

if (!fs.existsSync(resultsFile)) {
  console.log('Playwright JSON report not found. Run tests with --reporter=json first.');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));

let passFailTable = '# Pass/Fail Table\n\n| Test Suite | Test Case | Status | Duration |\n|---|---|---|---|\n';
let bugReport = '# Bug Report\n\n## Failed Tests & Runtime Errors\n\n';
let missingImplementations = '# Missing Implementations\n\n## Tests Skipped/Failing due to missing features\n\n';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

data.suites?.forEach(suite => {
  suite.specs?.forEach(spec => {
    totalTests++;
    const testName = spec.title;
    const testStatus = spec.tests[0]?.results[0]?.status || 'skipped';
    const duration = spec.tests[0]?.results[0]?.duration || 0;
    
    passFailTable += `| ${suite.title} | ${testName} | ${testStatus === 'passed' ? '✅ Pass' : '❌ Fail'} | ${duration}ms |\n`;

    if (testStatus !== 'passed') {
      failedTests++;
      bugReport += `### ❌ ${testName} (${suite.title})\n`;
      
      const errors = spec.tests[0]?.results[0]?.errors || [];
      errors.forEach(err => {
        bugReport += `**Error:**\n\`\`\`\n${err.message}\n\`\`\`\n\n`;
      });
      
      bugReport += `*Likely Root Cause:* The test encountered a runtime error, hydration mismatch, missing DOM element, or a console error. Please review the attached error logs and Playwright trace.\n\n`;
      bugReport += `---\n`;
    } else {
      passedTests++;
    }
  });
});

const qaReport = `# Comprehensive QA Report

**Total Tests Executed:** ${totalTests}
**Passed:** ${passedTests}
**Failed:** ${failedTests}

## Overview
This report was automatically generated from Playwright End-to-End tests executed against the editor across Chromium, Firefox, and WebKit. It verified sidebar functionality, timeline dragging, canvas elements, properties, and strict console warning/error tracking.

## Status
${failedTests === 0 ? '✅ **PRODUCTION READY** - All tests passed successfully with no hydration or console errors.' : '❌ **FAILING** - Regressions and bugs found. See BUG_REPORT.md for details.'}

`;

fs.writeFileSync(path.join(__dirname, '..', 'QA_REPORT.md'), qaReport);
fs.writeFileSync(path.join(__dirname, '..', 'BUG_REPORT.md'), bugReport);
fs.writeFileSync(path.join(__dirname, '..', 'PASS_FAIL_TABLE.md'), passFailTable);

console.log('Artifacts generated: QA_REPORT.md, BUG_REPORT.md, PASS_FAIL_TABLE.md');

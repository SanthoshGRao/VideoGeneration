const fs = require('fs');
const path = require('path');

const resultsFile = path.join(__dirname, '..', 'playwright-report.json');

if (!fs.existsSync(resultsFile)) {
  console.log('Playwright JSON report not found.');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));

let report = '# Sidebar Failure Report\n\n';

let failures = 0;

data.suites?.forEach(suite => {
  if (!suite.title.includes('sidebar.spec')) return;
  
  suite.suites?.forEach(sub => {
    sub.specs?.forEach(spec => {
      spec.tests.forEach(test => {
        const res = test.results[0];
        if (res && res.status !== 'passed') {
          failures++;
          report += `## ❌ ${spec.title}\n\n`;
          
          let errorMsg = 'Unknown Error';
          if (res.errors && res.errors.length > 0) {
            errorMsg = res.errors.map(e => e.message).join('\n');
          }
          
          // Extract expected, actual, selector from the error message using regex or string match if possible
          const selectorMatch = errorMsg.match(/Locator: (.*)/);
          const expectedMatch = errorMsg.match(/Expected: (.*)/);
          const actualMatch = errorMsg.match(/Received: (.*)/); // Playwright sometimes outputs Received or Actual

          report += `**Selector:** \`${selectorMatch ? selectorMatch[1] : 'Unknown'}\`\n`;
          report += `**Expected:** \`${expectedMatch ? expectedMatch[1] : 'visible/pass'}\`\n`;
          report += `**Actual:** \`${actualMatch ? actualMatch[1] : 'element not found/timeout'}\`\n\n`;
          
          // Attachments
          const screenshot = res.attachments?.find(a => a.contentType === 'image/png');
          if (screenshot) {
             report += `**Screenshot:** [View Screenshot](${screenshot.path})\n`;
          } else {
             report += `**Screenshot:** None captured\n`;
          }
          
          const trace = res.attachments?.find(a => a.name === 'trace');
          if (trace) {
             report += `**Trace / DOM Snapshot:** [View Trace](${trace.path})\n`;
          }

          report += `\n**Raw Error Log:**\n\`\`\`\n${errorMsg.substring(0, 1000)}...\n\`\`\`\n\n---\n`;
        }
      });
    });
  });
});

if (failures === 0) {
  report += '✅ All Sidebar Tests Passed Successfully!\n';
}

fs.writeFileSync(path.join(__dirname, '..', 'SIDEBAR_VERIFICATION_REPORT.md'), report);
console.log('SIDEBAR_VERIFICATION_REPORT.md generated.');

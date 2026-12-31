// Runs in the sandbox after the tests. Playwright saves what was on the page in a file next to the
// report, and only the report comes back, so this copies each of those files into it.
import fs from 'node:fs';

const MAX_CHARS = 20_000;
const report = JSON.parse(fs.readFileSync('/tmp/report.json', 'utf8'));

function visit(suite) {
  for (const spec of suite.specs ?? []) {
    for (const result of spec.tests.flatMap((t) => t.results)) {
      for (const attachment of result.attachments ?? []) {
        if (attachment.name !== 'error-context' || !attachment.path?.startsWith('/tmp/test-results/')) continue;
        attachment.body = Buffer.from(fs.readFileSync(attachment.path, 'utf8').slice(-MAX_CHARS)).toString('base64');
      }
    }
  }
  (suite.suites ?? []).forEach(visit);
}

report.suites.forEach(visit);
fs.writeFileSync('/tmp/report.json', JSON.stringify(report));

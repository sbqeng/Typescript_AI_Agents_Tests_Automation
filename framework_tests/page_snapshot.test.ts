import type { JSONReport } from '@playwright/test/reporter';
import { describe, expect, it } from 'vitest';
import { showFailures } from '../agents/debugger';
import { parseReport } from '../tools/test_runner';

const CONTEXT = '# Error details\n\n```\nboom\n```\n\n# Page snapshot\n\n```yaml\n- text: Your cart is empty.\n```\n';

const report = (attachment: object): JSONReport => {
  const result = { status: 'failed', errors: [{ message: 'boom' }], attachments: [{ name: 'error-context', contentType: 'text/markdown', ...attachment }] };
  return { errors: [], suites: [{ title: 'f', specs: [{ title: 't', tests: [{ status: 'unexpected', results: [result] }] }] }] } as unknown as JSONReport;
};

describe('the page at the failure', () => {
  it('is found when it follows the error, without a heading of its own', () => {
    const text = '# Error details\n\n```\nboom\n```\n\n```yaml\n- main:\n  - text: Your cart is empty.\n```\n\n# Test source\n\n```ts\nx\n```\n';
    expect(parseReport(report({ path: '/x' }), () => text).failures[0].page).toBe('- main:\n  - text: Your cart is empty.');
  });

  it('is read from the file that the report names, on this machine', () => {
    expect(parseReport(report({ path: '/x/error-context.md' }), () => CONTEXT).failures[0].page).toBe('- text: Your cart is empty.');
  });

  it('is read from inside the report, as the sandbox sends it', () => {
    const body = Buffer.from(CONTEXT).toString('base64');
    expect(parseReport(report({ body })).failures[0].page).toBe('- text: Your cart is empty.');
  });

  it('never opens a file that a report from the sandbox names', () => {
    expect(parseReport(report({ path: __filename })).failures).toEqual([{ title: 't', error: 'boom' }]);
  });

  it('is left out when the error already shows what was wrong', () => {
    expect(showFailures([{ title: 't', error: 'Expected: "1"\nReceived: "2"', page: '- text: x' }])).not.toContain('- text: x');
  });

  it('is shown once, however many failures share it', () => {
    const failure = { title: 't', error: 'Error: element(s) not found', page: '- text: Your cart is empty.' };
    expect(showFailures([failure, failure]).match(/Your cart is empty/g)).toHaveLength(1);
  });
});

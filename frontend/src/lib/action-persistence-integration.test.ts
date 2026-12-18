import { expect, it } from 'vitest';
import { withTestServer, TEST_ENV, queryPage } from '../../../server/routes/test-support';
import { makeNotionPage } from '../../../server/notion/test-support';
import { createActionApi } from './action-api';
import { createActionController, potentialMatches, submissionKey } from './action-controller';

it('reconciles a committed POST with a lost response through the real offline routes and adapter', async () => {
  const request = { title: 'Synthetic action', description: 'Offline only', priority: 'High' as const, status: 'Not started' as const, scenario: 'Simulated sample. Planning estimate, not a measurement.' };
  let committed = false;
  const page = makeNotionPage(request);
  await withTestServer({ create: async () => { committed = true; return page; }, query: async () => queryPage(committed ? [page] : []) }, TEST_ENV, async ({ baseUrl, client }) => {
    const api = createActionApi(async (url, init) => {
      const response = await fetch(baseUrl + url, init);
      if (init?.method === 'POST') { await response.text(); throw new TypeError('Synthetic lost response'); }
      return response;
    });
    const c = createActionController(api);
    await c.loadActions();
    await c.saveAction(request);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { unsubscribe(); reject(new Error('Reconciliation timed out')); }, 3000);
      const check = () => { if (c.getState().list.phase === 'loaded') { clearTimeout(timer); unsubscribe(); resolve(); } };
      const unsubscribe = c.subscribe(check); check();
    });
    expect(c.getState().submissions[submissionKey(request)]?.phase).toBe('uncertain');
    expect(potentialMatches(request, c.getState().list.actions)).toHaveLength(1);
    expect(c.getState().list.actions[0]?.scenario).toBe(request.scenario);
    expect(client.createCalls).toHaveLength(1);
  });
});

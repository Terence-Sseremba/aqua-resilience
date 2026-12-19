import { createElement } from 'react';
import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SaveSuggestion, SavedActions } from './action-persistence';
import { createActionController, submissionKey } from '../lib/action-controller';
import type { ActionApi } from '../lib/action-api';
const request = { title: 'Synthetic action', description: 'Offline', priority: 'High' as const, status: 'Not started' as const, scenario: 'Simulated sample' };
const action = { ...request, id: '22222222-2222-2222-2222-222222222222' };
const api: ActionApi = { listActions: async () => ({ok:true,value:[action]}), createAction: async () => ({ok:true,value:action}), updateActionStatus: async () => ({ok:true,value:action}) };
it('renders potential matches as inspectable links and requires explicit duplicate acknowledgement', async () => {
  const controller = createActionController(api); await controller.loadActions();
  const persistence = {controller,state:controller.getState()};
  const html = renderToStaticMarkup(createElement(SaveSuggestion, {title:request.title,request,persistence}));
  expect(html).toContain('Potentially matching'); expect(html).toContain('aria-disabled="true"');
  expect(html).toContain('type="checkbox"'); expect(html).toContain('href="#saved-action-');
  expect(html).toContain('newest 100'); expect(html).toContain('No match does not prove');
  expect(renderToStaticMarkup(createElement(SavedActions, {persistence}))).toContain(`id="saved-action-${action.id}"`);
});
it('renders uncertainty without claiming a matching record confirms the save', async () => {
  let committed = false;
  const controller = createActionController({...api,
    listActions: async () => ({ok:true,value:committed ? [action] : []}),
    createAction:async()=>{ committed = true; return {ok:false,error:{kind:'network',message:'Synthetic',uncertain:true}}; },
  });
  await controller.loadActions(); await controller.saveAction(request); await controller.loadActions();
  expect(controller.getState().submissions[submissionKey(request)]?.phase).toBe('uncertain');
  const html = renderToStaticMarkup(createElement(SaveSuggestion, {title:request.title,request,persistence:{controller,state:controller.getState()}}));
  expect(html).toContain('Create another action'); expect(html).toContain('do not confirm'); expect(html).toContain('role="alert"');
});

it('explains the readiness gate and offers a retry after retrieval failure', async () => {
  const controller = createActionController({...api, listActions: async () => ({ok:false,error:{kind:'unavailable',message:'Synthetic',uncertain:false}})});
  const render = () => renderToStaticMarkup(createElement(SaveSuggestion, {title:request.title,request,persistence:{controller,state:controller.getState()}}));
  const loading = controller.loadActions();
  expect(render()).toContain('aria-disabled="true"');
  expect(render()).toContain('being retrieved for duplicate checking');
  await loading;
  expect(render()).toContain('aria-disabled="true"');
  expect(render()).toContain('href="#saved-actions-refresh"');
  const list = renderToStaticMarkup(createElement(SavedActions, {persistence:{controller,state:controller.getState()}}));
  expect(list).toContain('id="saved-actions-refresh"');
  expect(list).toContain('Retry saved actions');
  expect(list).toContain('role="alert"');
});

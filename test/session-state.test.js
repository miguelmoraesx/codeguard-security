import assert from 'node:assert/strict';
import test from 'node:test';
import { analysisState, revisionsOf } from '../public/session-state.js';

const original = [{ id: 1, revision: 0, code: 'const a = 1;' }];
const current = revisionsOf(original);
const result = (total, partial = false) => ({ data: { summary: { total }, meta: { partial } } });
const report = (results, extra = {}) => ({ revisions: current, results, failures: [], ...extra });

test('empty and ready are distinct from a completed zero-finding report', () => {
  assert.equal(analysisState({ current: [] }), 'idle');
  assert.equal(analysisState({ current }), 'ready');
  assert.equal(analysisState({ current, report: report([result(0)]) }), 'without-findings');
  assert.equal(analysisState({ current, report: report([result(1)]) }), 'with-findings');
});

test('editing, clearing or replacing files marks the previous report stale', () => {
  const previous = report([result(1)]);
  for (const changed of [[], [{ id: 1, revision: 1 }], [{ id: 2, revision: 0 }]]) {
    assert.equal(analysisState({ current: changed, report: previous }), 'stale');
  }
});

test('running, partial and errors override the completed state appropriately', () => {
  assert.equal(analysisState({ running: true, current, report: report([result(1)]) }), 'running');
  assert.equal(analysisState({ current, report: report([result(0, true)]) }), 'partial');
  assert.equal(analysisState({ current, report: report([result(0)], { failures: ['unavailable'] }) }), 'partial');
  assert.equal(analysisState({ current, failure: { state: 'error', revisions: current } }), 'error');
  assert.equal(analysisState({ current: [], failure: { state: 'error', revisions: current } }), 'idle');
});

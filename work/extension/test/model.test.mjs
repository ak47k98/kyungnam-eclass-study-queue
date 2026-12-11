import test from 'node:test';
import assert from 'node:assert/strict';
import { assertCourseScope, makeQueue, parseRate, rateStatus } from '../src/model.mjs';

const key = 'N0000B00000';
const scope = { courseKey: key, currentCourseKey: key, mode: 'current' };
const lesson = (id, extra = {}) => ({ id, courseKey: key, available: true, videoCompletion: 'incomplete', attendance: 'absent', ...extra });

test('course scope requires an identity and a valid mode', () => {
  assert.throws(() => assertCourseScope('', scope));
  assert.throws(() => assertCourseScope(key, { ...scope, mode: 'all' }));
  assert.equal(assertCourseScope('another-course', { ...scope, mode: 'global' }), true);
  assert.equal(assertCourseScope(key, { ...scope, mode: 'global' }), true);
});

test('current course mode stops if course identity changes', () => {
  assert.throws(() => assertCourseScope('another-course', scope), /已切换/);
});

test('the two completion standards preserve the observed 11-versus-10 difference', () => {
  const rows = [lesson('9000001', { attendance: 'attended' }), ...Array.from({ length: 10 }, (_, i) => lesson(String(9000002 + i)))];
  assert.equal(makeQueue(rows, { ...scope, criterion: 'video' }).length, 11);
  assert.equal(makeQueue(rows, { ...scope, criterion: 'attendance' }).length, 10);
});

test('queue skips completed, unknown, unavailable and duplicate entries', () => {
  const rows = [lesson('done', { attendance: 'attended', videoCompletion: 'complete' }), lesson('unknown', { attendance: 'unknown', videoCompletion: 'unknown' }), lesson('closed', { available: false }), lesson('partial', { attendance: 'partial' }), lesson('partial', { attendance: 'partial' })];
  assert.deepEqual(makeQueue(rows, { ...scope, criterion: 'attendance' }).map(x => x.id), ['partial']);
  assert.deepEqual(makeQueue(rows, { ...scope, criterion: 'video' }).map(x => x.id), ['partial']);
  assert.throws(() => makeQueue(rows, { ...scope, criterion: undefined }));
});

test('cross-course or unidentified lesson contaminations stop the queue', () => {
  assert.throws(() => makeQueue([lesson('other', { courseKey: 'another-course' })], { ...scope, criterion: 'video' }));
  assert.throws(() => makeQueue([lesson('')], { ...scope, criterion: 'video' }));
});

test('a 16x media rate is not reported as verified platform credit', () => {
  assert.equal(rateStatus({ requested: 16, observed: 16 }).verified, false);
  assert.equal(rateStatus({ requested: 16, observed: 1, credit: 'supported' }).verified, false);
  assert.equal(rateStatus({ requested: 16, observed: 16, credit: 'unsupported' }).verified, false);
  assert.equal(rateStatus({ requested: 16, observed: 16, credit: 'supported' }).verified, true);
  for (const invalid of [0, 17, Infinity, 'invalid']) assert.throws(() => parseRate(invalid));
});

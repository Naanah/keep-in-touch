const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rotation.js');

const NOW = new Date('2026-12-27T12:00:00Z');

test('cooldown and due date math respects priority intervals', () => {
  const highDue = { id: '1', name: 'Elder', priority: 'high', lastCalled: R.daysAgoISO(7, NOW) };
  const highWaiting = { id: '2', name: 'Elder 2', priority: 'high', lastCalled: R.daysAgoISO(4, NOW) };
  const brandNew = { id: '3', name: 'Friend', priority: 'casual', lastCalled: null };

  assert.equal(R.getCooldownDays(highDue), 7);
  assert.equal(R.getDaysUntilDue(highDue, NOW), 0);
  assert.equal(R.isDue(highDue, NOW), true);
  assert.equal(R.getDueLabel(highDue, NOW).text, 'Due today');

  assert.equal(R.getDaysUntilDue(highWaiting, NOW), 3);
  assert.equal(R.isDue(highWaiting, NOW), false);
  assert.equal(R.getDueLabel(highWaiting, NOW).text, 'Due in 3 days');

  assert.equal(R.isDue(brandNew, NOW), true);
  assert.equal(R.getDueLabel(brandNew, NOW).text, 'New — ready to call');
  assert.equal(R.getProgressPercent(brandNew, NOW), 100);
});

test('overdue labels pluralize correctly', () => {
  const oneDayOverdue = { id: '1', name: 'A', priority: 'high', lastCalled: R.daysAgoISO(8, NOW) };
  const fiveDaysOverdue = { id: '2', name: 'B', priority: 'high', lastCalled: R.daysAgoISO(12, NOW) };

  assert.equal(R.getDueLabel(oneDayOverdue, NOW).text, '1 day overdue');
  assert.equal(R.getDueLabel(fiveDaysOverdue, NOW).text, '5 days overdue');
});

test('pickWeightedRandom returns unique items up to pool size', () => {
  const pool = [
    { id: 'a', name: 'A', priority: 'high', lastCalled: R.daysAgoISO(14, NOW) },
    { id: 'b', name: 'B', priority: 'medium', lastCalled: R.daysAgoISO(20, NOW) },
    { id: 'c', name: 'C', priority: 'casual', lastCalled: null },
  ];

  const picked = R.pickWeightedRandom(pool, 5, () => 0.42, NOW);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked.map((c) => c.id)).size, 3);
});

test('resizeWeeklyBatch preserves existing due picks when growing or shrinking', () => {
  const contacts = [
    { id: 'a', name: 'A', priority: 'high', lastCalled: R.daysAgoISO(10, NOW) },
    { id: 'b', name: 'B', priority: 'medium', lastCalled: R.daysAgoISO(16, NOW) },
    { id: 'c', name: 'C', priority: 'normal', lastCalled: null },
    { id: 'd', name: 'D', priority: 'high', lastCalled: R.daysAgoISO(2, NOW) }, // on cooldown
  ];

  const grown = R.resizeWeeklyBatch(contacts, ['a', 'b', 'd'], 3, () => 0.1, NOW);
  assert.deepEqual(grown, ['a', 'b', 'c']);

  const shrunk = R.resizeWeeklyBatch(contacts, ['a', 'b', 'c'], 1, () => 0.1, NOW);
  assert.deepEqual(shrunk, ['a']);
});

test('sanitizeImportedState migrates legacy lastCalled into callHistory and drops invalid entries', () => {
  const result = R.sanitizeImportedState({
    batchSize: 99,
    weeklyIds: ['k1', 'missing-id', 'k1'],
    contacts: [
      { id: 'k1', name: '  Grandma  ', priority: 'high', lastCalled: '2026-12-20T00:00:00.000Z' },
      { id: 'k1', name: 'Duplicate ID', priority: 'unknown-tier', lastCalled: 'not-a-date' },
      { id: 'blank', name: '   ' },
    ],
  });

  assert.equal(result.batchSize, 5);
  assert.equal(result.contacts.length, 2);
  assert.equal(result.contacts[0].name, 'Grandma');
  assert.equal(result.contacts[0].callHistory.length, 1);
  assert.equal(result.contacts[0].callHistory[0].at, '2026-12-20T00:00:00.000Z');
  assert.equal(result.contacts[1].priority, 'medium');
  assert.equal(result.contacts[1].lastCalled, null);
  assert.deepEqual(result.contacts[1].callHistory, []);
  assert.notEqual(result.contacts[0].id, result.contacts[1].id);
  assert.deepEqual(result.weeklyIds, ['k1']);
});

test('recordCall, undo snapshot, and removeCallEntry keep lastCalled in sync', () => {
  const contact = {
    id: '1',
    name: 'Aunt Zeynep',
    priority: 'medium',
    lastCalled: '2026-12-01T10:00:00.000Z',
    callHistory: [{ at: '2026-12-01T10:00:00.000Z', note: 'First call' }],
  };

  const snapshot = R.recordCall(contact, {
    at: '2026-12-27T11:00:00.000Z',
    note: '  Chatted about winter plans  ',
  });

  assert.equal(contact.callHistory.length, 2);
  assert.equal(contact.lastCalled, '2026-12-27T11:00:00.000Z');
  assert.equal(contact.callHistory[0].note, 'Chatted about winter plans');

  // Remove the newest entry -> falls back to Dec 1
  R.removeCallEntry(contact, 0);
  assert.equal(contact.callHistory.length, 1);
  assert.equal(contact.lastCalled, '2026-12-01T10:00:00.000Z');

  // Remove the last remaining entry -> lastCalled becomes null
  R.removeCallEntry(contact, 0);
  assert.equal(contact.callHistory.length, 0);
  assert.equal(contact.lastCalled, null);

  // Restoring undo snapshot brings back original state
  contact.lastCalled = snapshot.prevLastCalled;
  contact.callHistory = snapshot.prevHistory;
  assert.equal(contact.lastCalled, '2026-12-01T10:00:00.000Z');
  assert.equal(contact.callHistory.length, 1);
});

test('sanitizePhoneHref and sanitizeWhatsAppDigits format links safely', () => {
  assert.equal(R.sanitizePhoneHref('+90 (555) 123-4567'), '+90(555)123-4567');
  assert.equal(R.sanitizePhoneHref('javascript:alert(1)'), '(1)');

  assert.equal(R.sanitizeWhatsAppDigits('+90 (555) 123-4567'), '905551234567');
  assert.equal(R.sanitizeWhatsAppDigits('12345'), '');
  assert.equal(R.sanitizeWhatsAppDigits(''), '');
});

/**
 * Keep in Touch — Pure rotation, scheduling, and sanitization logic.
 * Works both directly in the browser (window.KeepInTouchRotation) and in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.KeepInTouchRotation = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const STORAGE_KEY = 'keep_in_touch_v1';
  const MS_PER_DAY = 86400000;

  const PRIORITY_CONFIG = Object.freeze({
    high: {
      label: 'High',
      days: 7,
      rank: 1,
      freqText: 'Every 1 wk',
      badgeClass: 'badge--high',
    },
    medium: {
      label: 'Medium',
      days: 14,
      rank: 2,
      freqText: 'Every 2 wks',
      badgeClass: 'badge--medium',
    },
    normal: {
      label: 'Normal',
      days: 21,
      rank: 3,
      freqText: 'Every 3 wks',
      badgeClass: 'badge--normal',
    },
    casual: {
      label: 'Casual',
      days: 28,
      rank: 4,
      freqText: 'Every 4 wks',
      badgeClass: 'badge--casual',
    },
  });

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  /**
   * Converts a Date (or ISO string) into a DST-safe local calendar day index.
   */
  function toLocalDayNumber(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
  }

  function daysAgoISO(days, now = new Date()) {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    return d.toISOString();
  }

  function getPriorityConfig(priority) {
    return PRIORITY_CONFIG[priority] || PRIORITY_CONFIG.medium;
  }

  function getCooldownDays(contact) {
    return getPriorityConfig(contact && contact.priority).days;
  }

  function getDaysSince(isoString, now = new Date()) {
    if (!isoString) return null;
    const targetDay = toLocalDayNumber(isoString);
    const today = toLocalDayNumber(now);
    if (targetDay === null || today === null) return null;
    return today - targetDay;
  }

  function getDaysUntilDue(contact, now = new Date()) {
    if (!contact || !contact.lastCalled) return 0;
    const elapsed = getDaysSince(contact.lastCalled, now);
    if (elapsed === null) return 0;
    return getCooldownDays(contact) - elapsed;
  }

  function isDue(contact, now = new Date()) {
    return getDaysUntilDue(contact, now) <= 0;
  }

  function isCalledThisWeek(contact, now = new Date()) {
    if (!contact || !contact.lastCalled) return false;
    const days = getDaysSince(contact.lastCalled, now);
    return days !== null && days >= 0 && days < 7;
  }

  function getDueLabel(contact, now = new Date()) {
    if (!contact || !contact.lastCalled) {
      return { text: 'New — ready to call', overdue: true };
    }
    const daysUntil = getDaysUntilDue(contact, now);
    if (daysUntil === 0) return { text: 'Due today', overdue: true };
    if (daysUntil < 0) {
      const overdue = Math.abs(daysUntil);
      return {
        text: `${overdue} day${overdue === 1 ? '' : 's'} overdue`,
        overdue: true,
      };
    }
    if (daysUntil === 1) return { text: 'Due tomorrow', overdue: false };
    return { text: `Due in ${daysUntil} days`, overdue: false };
  }

  function getLastCalledLabel(contact, now = new Date()) {
    if (!contact || !contact.lastCalled) return 'Not called yet';
    const days = getDaysSince(contact.lastCalled, now);
    if (days === null) return 'Not called yet';
    if (days <= 0) return 'Called today';
    if (days === 1) return 'Called yesterday';
    return `Last called ${days} days ago`;
  }

  function getProgressPercent(contact, now = new Date()) {
    if (!contact || !contact.lastCalled) return 100;
    const cooldown = getCooldownDays(contact);
    const daysSince = getDaysSince(contact.lastCalled, now);
    if (daysSince === null) return 100;
    const elapsed = Math.max(0, daysSince);
    return Math.min(100, Math.round((elapsed / cooldown) * 100));
  }

  /**
   * Computes selection weight for an overdue/due contact.
   * Higher priority and more overdue days increase selection probability without making it rigid.
   */
  function getSelectionWeight(contact, now = new Date()) {
    const pRank = getPriorityConfig(contact.priority).rank;
    const priorityBonus = (5 - pRank) * 1.5; // high=6, medium=4.5, normal=3, casual=1.5
    const overdueDays = contact.lastCalled
      ? Math.max(0, -getDaysUntilDue(contact, now))
      : 5;
    return priorityBonus + Math.min(overdueDays, 21) * 0.4 + 1;
  }

  function pickWeightedRandom(pool, count, rng = Math.random, now = new Date()) {
    const remaining = [...pool];
    const chosen = [];
    const limit = Math.max(0, Math.min(count, remaining.length));

    while (chosen.length < limit && remaining.length > 0) {
      const weights = remaining.map((c) => getSelectionWeight(c, now));
      const totalWeight = weights.reduce((sum, w) => sum + w, 0);
      let r = rng() * totalWeight;
      let idx = weights.length - 1;
      for (let i = 0; i < weights.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          idx = i;
          break;
        }
      }
      chosen.push(remaining.splice(idx, 1)[0]);
    }

    return chosen;
  }

  /**
   * Adjusts an existing weekly batch to a new size while preserving current valid picks.
   */
  function resizeWeeklyBatch(contacts, currentWeeklyIds, newBatchSize, rng = Math.random, now = new Date()) {
    const byId = new Map(contacts.map((c) => [c.id, c]));
    const kept = [];
    const seen = new Set();

    for (const id of currentWeeklyIds) {
      if (seen.has(id)) continue;
      const contact = byId.get(id);
      if (contact && isDue(contact, now)) {
        kept.push(id);
        seen.add(id);
      }
    }

    if (kept.length >= newBatchSize) {
      return kept.slice(0, newBatchSize);
    }

    const duePool = contacts.filter((c) => isDue(c, now) && !seen.has(c.id));
    const extras = pickWeightedRandom(duePool, newBatchSize - kept.length, rng, now);
    return [...kept, ...extras.map((c) => c.id)];
  }

  function sanitizePhoneHref(phone) {
    return String(phone || '').replace(/[^\d+*#()-]/g, '');
  }

  function sanitizeContact(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || '').trim();
    if (!name) return null;

    const priority = Object.prototype.hasOwnProperty.call(PRIORITY_CONFIG, raw.priority)
      ? raw.priority
      : 'medium';

    let lastCalled = null;
    if (raw.lastCalled) {
      const parsed = new Date(raw.lastCalled);
      if (!Number.isNaN(parsed.getTime())) {
        lastCalled = parsed.toISOString();
      }
    }

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId(),
      name,
      relationship: String(raw.relationship || '').trim(),
      phone: String(raw.phone || '').trim(),
      priority,
      note: String(raw.note || '').trim(),
      lastCalled,
      isSample: Boolean(raw.isSample),
    };
  }

  function sanitizeImportedState(parsed) {
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.contacts)) {
      throw new Error('Backup file must contain a contacts array.');
    }

    const seenIds = new Set();
    const contacts = [];
    for (const item of parsed.contacts) {
      const clean = sanitizeContact(item);
      if (!clean) continue;
      while (seenIds.has(clean.id)) {
        clean.id = generateId();
      }
      seenIds.add(clean.id);
      contacts.push(clean);
    }

    const batchSize = Math.min(5, Math.max(1, Number(parsed.batchSize) || 3));
    const weeklyIds = Array.isArray(parsed.weeklyIds)
      ? [...new Set(parsed.weeklyIds.filter((id) => seenIds.has(id)))]
      : [];

    return { contacts, batchSize, weeklyIds };
  }

  function createSampleContacts(now = new Date()) {
    return [
      {
        id: generateId(),
        name: 'Grandma Ayşe',
        relationship: 'Elder / Grandma',
        phone: '',
        priority: 'high',
        note: 'Ask how her garden and knee are doing. Loves morning calls.',
        lastCalled: daysAgoISO(10, now),
        isSample: true,
      },
      {
        id: generateId(),
        name: 'Aunt Zeynep',
        relationship: 'Aunt',
        phone: '',
        priority: 'medium',
        note: 'Check in about the upcoming family dinner.',
        lastCalled: daysAgoISO(17, now),
        isSample: true,
      },
      {
        id: generateId(),
        name: 'Mert Kaya',
        relationship: 'Close Friend',
        phone: '',
        priority: 'normal',
        note: 'Catch up on his new apartment.',
        lastCalled: null,
        isSample: true,
      },
      {
        id: generateId(),
        name: 'Uncle Hasan',
        relationship: 'Elder / Uncle',
        phone: '',
        priority: 'medium',
        note: 'Share photos from last weekend.',
        lastCalled: daysAgoISO(5, now),
        isSample: true,
      },
      {
        id: generateId(),
        name: 'Selin Demir',
        relationship: 'Old Colleague',
        phone: '',
        priority: 'casual',
        note: 'See how her new job is going.',
        lastCalled: daysAgoISO(31, now),
        isSample: true,
      },
    ];
  }

  return {
    STORAGE_KEY,
    PRIORITY_CONFIG,
    generateId,
    toLocalDayNumber,
    daysAgoISO,
    getPriorityConfig,
    getCooldownDays,
    getDaysSince,
    getDaysUntilDue,
    isDue,
    isCalledThisWeek,
    getDueLabel,
    getLastCalledLabel,
    getProgressPercent,
    getSelectionWeight,
    pickWeightedRandom,
    resizeWeeklyBatch,
    sanitizePhoneHref,
    sanitizeContact,
    sanitizeImportedState,
    createSampleContacts,
  };
});

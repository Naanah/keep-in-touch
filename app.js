/**
 * Keep in Touch — UI controller and localStorage state manager.
 * Relies on window.KeepInTouchRotation (loaded via rotation.js).
 */
(function () {
  const R = window.KeepInTouchRotation;

  const state = {
    contacts: [],
    batchSize: 3,
    weeklyIds: [],
    activeTab: 'week',
    filter: 'all',
    sort: 'due',
    search: '',
  };

  let confirmCallback = null;
  let toastTimer = null;

  // ---------- Persistence ----------
  function loadState() {
    try {
      const raw = localStorage.getItem(R.STORAGE_KEY);
      if (raw) {
        const parsed = R.sanitizeImportedState(JSON.parse(raw));
        state.contacts = parsed.contacts;
        state.batchSize = parsed.batchSize;
        state.weeklyIds = parsed.weeklyIds;
        pruneWeeklyIds();
        return;
      }
    } catch (e) {
      console.warn('Could not load saved state:', e);
    }

    // First visit: pre-populate editable sample contacts
    state.contacts = R.createSampleContacts();
    state.batchSize = 3;
    state.weeklyIds = [];
    generateWeeklyList(true);
    saveState();
  }

  function saveState() {
    try {
      localStorage.setItem(
        R.STORAGE_KEY,
        JSON.stringify({
          contacts: state.contacts,
          batchSize: state.batchSize,
          weeklyIds: state.weeklyIds,
        })
      );
    } catch (e) {
      console.warn('Could not save state:', e);
    }
  }

  function pruneWeeklyIds() {
    const dueIds = new Set(state.contacts.filter((c) => R.isDue(c)).map((c) => c.id));
    state.weeklyIds = [...new Set(state.weeklyIds.filter((id) => dueIds.has(id)))];
  }

  // ---------- Actions ----------
  function getDueContacts() {
    return state.contacts.filter((c) => R.isDue(c));
  }

  function generateWeeklyList(silent = false) {
    const due = getDueContacts();
    const picked = R.pickWeightedRandom(due, state.batchSize);
    state.weeklyIds = picked.map((c) => c.id);
    saveState();
    render();
    if (!silent) {
      if (due.length === 0) {
        showToast('Everyone is on cooldown — you’re all caught up!');
      } else {
        showToast(
          `Picked ${picked.length} ${picked.length === 1 ? 'person' : 'people'} for this week.`
        );
      }
    }
  }

  function swapPerson(oldId) {
    const dueContacts = getDueContacts();
    const candidates = dueContacts.filter((c) => !state.weeklyIds.includes(c.id));

    if (candidates.length === 0) {
      showToast('No other overdue people available to swap right now.');
      return;
    }

    const [replacement] = R.pickWeightedRandom(candidates, 1);
    const pos = state.weeklyIds.indexOf(oldId);
    if (pos !== -1 && replacement) {
      state.weeklyIds[pos] = replacement.id;
      saveState();
      render();
      showToast(`Swapped in ${replacement.name}.`);
    }
  }

  function markAsCalled(id) {
    const contact = state.contacts.find((c) => c.id === id);
    if (!contact) return;

    contact.lastCalled = new Date().toISOString();
    state.weeklyIds = state.weeklyIds.filter((wId) => wId !== id);
    saveState();
    render();

    const weeks = Math.round(R.getCooldownDays(contact) / 7);
    showToast(
      `Logged call with ${contact.name}! Next due in ${weeks} week${weeks === 1 ? '' : 's'}.`
    );
  }

  function deleteContact(id) {
    const contact = state.contacts.find((c) => c.id === id);
    if (!contact) return;

    openConfirm(
      'Remove person?',
      `Remove ${contact.name} from your call rotation?`,
      () => {
        state.contacts = state.contacts.filter((c) => c.id !== id);
        state.weeklyIds = state.weeklyIds.filter((wId) => wId !== id);
        saveState();
        render();
        showToast(`Removed ${contact.name}.`);
      }
    );
  }

  function clearSampleContacts() {
    const remaining = state.contacts.filter((c) => !c.isSample);
    const removedCount = state.contacts.length - remaining.length;
    if (removedCount === 0) return;

    state.contacts = remaining;
    pruneWeeklyIds();
    saveState();
    render();
    showToast(`Cleared ${removedCount} sample contact${removedCount === 1 ? '' : 's'}.`);
  }

  // ---------- Rendering ----------
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderSampleBanner() {
    const hasSamples = state.contacts.some((c) => c.isSample);
    document.getElementById('sampleBanner').classList.toggle('hidden', !hasSamples);
  }

  function renderStats() {
    const dueCount = state.contacts.filter((c) => R.isDue(c)).length;
    const cooldownCount = state.contacts.length - dueCount;
    const calledWeekCount = state.contacts.filter((c) => R.isCalledThisWeek(c)).length;

    document.getElementById('statDue').textContent = String(dueCount);
    document.getElementById('statCooldown').textContent = String(cooldownCount);
    document.getElementById('statTotal').textContent = String(state.contacts.length);
    document.getElementById('statCalledWeek').textContent = String(calledWeekCount);
  }

  function renderWeeklyList() {
    const container = document.getElementById('weeklyListContainer');
    const subtitle = document.getElementById('weekSubtitle');
    const dueContacts = getDueContacts();

    pruneWeeklyIds();
    const activeList = state.weeklyIds
      .map((id) => state.contacts.find((c) => c.id === id))
      .filter((c) => c && R.isDue(c));

    if (state.contacts.length === 0) {
      subtitle.textContent = 'Add a few people you care about to start your gentle rotation.';
      container.className = 'weekly-empty-wrap';
      container.innerHTML = `
        <div class="empty-state">
          <p class="empty-state__title">Your rotation is empty</p>
          <p class="empty-state__text">
            Add elders, family, or friends and we’ll remind you a few at a time.
          </p>
          <button type="button" data-action="open-add" class="btn btn--primary">
            + Add Your First Person
          </button>
        </div>
      `;
      return;
    }

    if (dueContacts.length === 0) {
      subtitle.textContent = 'Everyone is on cooldown right now. Take a breather!';
      container.className = 'weekly-empty-wrap';
      container.innerHTML = `
        <div class="empty-state empty-state--calm">
          <div class="empty-state__icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
          </div>
          <p class="empty-state__title">You’re all caught up!</p>
          <p class="empty-state__text empty-state__text--no-btn">
            Everyone in your circle has been called recently. Check back when the next person comes off cooldown.
          </p>
        </div>
      `;
      return;
    }

    if (activeList.length === 0) {
      subtitle.textContent = `${dueContacts.length} ${dueContacts.length === 1 ? 'person is' : 'people are'} ready for a call.`;
      container.className = 'weekly-empty-wrap';
      container.innerHTML = `
        <div class="empty-state">
          <p class="empty-state__title">Ready for your next batch?</p>
          <p class="empty-state__text">
            You have ${dueContacts.length} ${dueContacts.length === 1 ? 'person' : 'people'} due. Pick up to ${state.batchSize} to focus on this week.
          </p>
          <button type="button" data-action="generate-week" class="btn btn--primary">
            Generate This Week’s List
          </button>
        </div>
      `;
      return;
    }

    const fewerNote =
      dueContacts.length < state.batchSize
        ? ` (showing all ${dueContacts.length} currently due)`
        : ` (${dueContacts.length} total due)`;
    subtitle.textContent = `Focus on just ${activeList.length} ${activeList.length === 1 ? 'call' : 'calls'} this week${fewerNote}.`;

    container.className = 'weekly-grid';
    container.innerHTML = activeList
      .map((contact) => {
        const p = R.getPriorityConfig(contact.priority);
        const canSwap = dueContacts.length > activeList.length;
        const safeId = escapeHtml(contact.id);
        const phoneHref = R.sanitizePhoneHref(contact.phone);

        return `
          <article class="person-card">
            <div>
              <div class="person-card__top">
                <span class="badge ${p.badgeClass}">${p.label} · ${p.freqText}</span>
                <span class="person-card__last">${escapeHtml(R.getLastCalledLabel(contact))}</span>
              </div>

              <h3 class="person-card__name">${escapeHtml(contact.name)}</h3>
              ${contact.relationship ? `<p class="person-card__rel">${escapeHtml(contact.relationship)}</p>` : ''}

              ${
                contact.phone && phoneHref
                  ? `
                <a href="tel:${escapeHtml(phoneHref)}" class="phone-pill">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                  </svg>
                  ${escapeHtml(contact.phone)}
                </a>
              `
                  : ''
              }

              ${contact.note ? `<p class="person-card__note">${escapeHtml(contact.note)}</p>` : ''}
            </div>

            <div class="person-card__actions">
              <button type="button" data-action="mark-called" data-id="${safeId}" class="btn btn--primary btn--flex">
                <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
                Mark Called
              </button>
              <button
                type="button"
                data-action="swap"
                data-id="${safeId}"
                ${canSwap ? '' : 'disabled'}
                title="${canSwap ? 'Swap for another overdue person' : 'No other overdue people to swap'}"
                class="btn btn--surface btn--sm"
              >
                Swap
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderUpcomingPreview() {
    const container = document.getElementById('upcomingPreview');
    const waiting = state.contacts
      .filter((c) => !R.isDue(c))
      .sort((a, b) => R.getDaysUntilDue(a) - R.getDaysUntilDue(b))
      .slice(0, 4);

    if (waiting.length === 0) {
      container.innerHTML = `<span class="upcoming-empty">No one is on cooldown right now.</span>`;
      return;
    }

    container.innerHTML = waiting
      .map((c) => {
        const d = R.getDaysUntilDue(c);
        return `
          <span class="upcoming-chip">
            <span class="upcoming-chip__name">${escapeHtml(c.name)}</span>
            <span class="upcoming-chip__days">· ${d === 1 ? 'tomorrow' : `in ${d}d`}</span>
          </span>
        `;
      })
      .join('');
  }

  function renderDirectory() {
    const container = document.getElementById('directoryContainer');
    const q = state.search.trim().toLowerCase();

    const list = state.contacts.filter((c) => {
      if (state.filter === 'due' && !R.isDue(c)) return false;
      if (state.filter === 'waiting' && R.isDue(c)) return false;
      if (q) {
        const hay = `${c.name} ${c.relationship || ''} ${c.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (state.sort === 'name') return a.name.localeCompare(b.name);
      if (state.sort === 'priority') {
        const ra = R.getPriorityConfig(a.priority).rank;
        const rb = R.getPriorityConfig(b.priority).rank;
        if (ra !== rb) return ra - rb;
        return R.getDaysUntilDue(a) - R.getDaysUntilDue(b);
      }
      return R.getDaysUntilDue(a) - R.getDaysUntilDue(b);
    });

    if (list.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <p class="empty-state__text empty-state__text--no-btn">
            No contacts match your current filter.
          </p>
        </div>
      `;
      return;
    }

    container.innerHTML = list
      .map((contact) => {
        const p = R.getPriorityConfig(contact.priority);
        const dueInfo = R.getDueLabel(contact);
        const pct = R.getProgressPercent(contact);
        const safeId = escapeHtml(contact.id);

        return `
          <div class="directory-row">
            <div class="directory-row__info">
              <div class="directory-row__head">
                <h3 class="directory-row__name">${escapeHtml(contact.name)}</h3>
                ${contact.relationship ? `<span class="rel-chip">${escapeHtml(contact.relationship)}</span>` : ''}
                <span class="badge ${p.badgeClass}">${p.label} · ${p.freqText}</span>
              </div>

              ${contact.note ? `<p class="directory-row__note">${escapeHtml(contact.note)}</p>` : ''}

              <div class="progress-block">
                <div class="progress-block__meta">
                  <span class="progress-block__due ${dueInfo.overdue ? 'progress-block__due--overdue' : ''}">
                    ${escapeHtml(dueInfo.text)}
                  </span>
                  <span class="progress-block__last">${escapeHtml(R.getLastCalledLabel(contact))}</span>
                </div>
                <div class="progress-track">
                  <div
                    class="progress-fill ${dueInfo.overdue ? 'progress-fill--overdue' : ''}"
                    style="width: ${pct}%"
                  ></div>
                </div>
              </div>
            </div>

            <div class="directory-row__actions">
              <button type="button" data-action="mark-called" data-id="${safeId}" class="btn btn--primary btn--sm">
                Mark Called
              </button>
              <button type="button" data-action="edit" data-id="${safeId}" class="btn btn--surface btn--sm">
                Edit
              </button>
              <button
                type="button"
                data-action="delete"
                data-id="${safeId}"
                class="btn btn--danger-ghost"
                title="Delete person"
                aria-label="Delete ${escapeHtml(contact.name)}"
              >
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                </svg>
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function render() {
    document.getElementById('batchSizeSelect').value = String(state.batchSize);
    renderSampleBanner();
    renderStats();
    renderWeeklyList();
    renderUpcomingPreview();
    renderDirectory();
  }

  // ---------- Modals & Toast ----------
  function showToast(message) {
    const toast = document.getElementById('toast');
    document.getElementById('toastText').textContent = message;
    toast.classList.remove('hidden', 'toast--enter');
    void toast.offsetWidth; // restart animation cleanly
    toast.classList.add('toast--enter');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
      toast.classList.remove('toast--enter');
    }, 2800);
  }

  function openAddModal() {
    document.getElementById('modalTitle').textContent = 'Add a Person';
    document.getElementById('editPersonId').value = '';
    document.getElementById('personForm').reset();
    document.getElementById('personPriority').value = 'medium';
    document.getElementById('personModal').classList.remove('hidden');
    document.getElementById('personName').focus();
  }

  function openEditModal(id) {
    const contact = state.contacts.find((c) => c.id === id);
    if (!contact) return;

    document.getElementById('modalTitle').textContent = 'Edit Person';
    document.getElementById('editPersonId').value = contact.id;
    document.getElementById('personName').value = contact.name;
    document.getElementById('personRelationship').value = contact.relationship || '';
    document.getElementById('personPhone').value = contact.phone || '';
    document.getElementById('personPriority').value = contact.priority || 'medium';
    document.getElementById('personNote').value = contact.note || '';

    document.getElementById('personModal').classList.remove('hidden');
    document.getElementById('personName').focus();
  }

  function closePersonModal() {
    document.getElementById('personModal').classList.add('hidden');
  }

  function openConfirm(title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    confirmCallback = onConfirm;
    document.getElementById('confirmModal').classList.remove('hidden');
    document.getElementById('confirmOkBtn').focus();
  }

  function closeConfirmModal() {
    document.getElementById('confirmModal').classList.add('hidden');
    confirmCallback = null;
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.getElementById('tabWeek').classList.toggle('hidden', tab !== 'week');
    document.getElementById('tabEveryone').classList.toggle('hidden', tab !== 'everyone');

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle('tab-btn--active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  // ---------- Event Delegation & Listeners ----------
  function handleActionClick(e) {
    const button = e.target.closest('[data-action]');
    if (!button || button.disabled) return;

    const { action, id } = button.dataset;
    if (action === 'mark-called' && id) markAsCalled(id);
    else if (action === 'swap' && id) swapPerson(id);
    else if (action === 'edit' && id) openEditModal(id);
    else if (action === 'delete' && id) deleteContact(id);
    else if (action === 'open-add') openAddModal();
    else if (action === 'generate-week') generateWeeklyList(false);
  }

  document.getElementById('weeklyListContainer').addEventListener('click', handleActionClick);
  document.getElementById('directoryContainer').addEventListener('click', handleActionClick);

  document.getElementById('openAddModalBtn').addEventListener('click', openAddModal);
  document.getElementById('closeModalBtn').addEventListener('click', closePersonModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closePersonModal);
  document.getElementById('personModal').addEventListener('click', (e) => {
    if (e.target.id === 'personModal') closePersonModal();
  });

  document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirmModal);
  document.getElementById('confirmModal').addEventListener('click', (e) => {
    if (e.target.id === 'confirmModal') closeConfirmModal();
  });
  document.getElementById('confirmOkBtn').addEventListener('click', () => {
    if (confirmCallback) confirmCallback();
    closeConfirmModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('confirmModal').classList.contains('hidden')) {
      closeConfirmModal();
    } else if (!document.getElementById('personModal').classList.contains('hidden')) {
      closePersonModal();
    }
  });

  document.getElementById('clearSamplesBtn').addEventListener('click', clearSampleContacts);

  document.getElementById('personForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('editPersonId').value;
    const name = document.getElementById('personName').value.trim();
    if (!name) return;

    const payload = {
      name,
      relationship: document.getElementById('personRelationship').value.trim(),
      phone: document.getElementById('personPhone').value.trim(),
      priority: document.getElementById('personPriority').value,
      note: document.getElementById('personNote').value.trim(),
      isSample: false,
    };

    if (id) {
      const existing = state.contacts.find((c) => c.id === id);
      if (existing) Object.assign(existing, payload);
      showToast(`Updated ${name}.`);
    } else {
      const newPerson = {
        id: R.generateId(),
        ...payload,
        lastCalled: null,
      };
      state.contacts.push(newPerson);
      if (state.weeklyIds.length < state.batchSize) {
        state.weeklyIds.push(newPerson.id);
      }
      showToast(`Added ${name} to your rotation.`);
    }

    saveState();
    render();
    closePersonModal();
  });

  document.getElementById('batchSizeSelect').addEventListener('change', (e) => {
    state.batchSize = Math.min(5, Math.max(1, Number(e.target.value) || 3));
    state.weeklyIds = R.resizeWeeklyBatch(state.contacts, state.weeklyIds, state.batchSize);
    saveState();
    render();
    showToast(`Batch size set to ${state.batchSize}.`);
  });

  document.getElementById('shuffleListBtn').addEventListener('click', () => generateWeeklyList(false));
  document.getElementById('goToEveryoneBtn').addEventListener('click', () => switchTab('everyone'));

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      document.querySelectorAll('.filter-btn').forEach((b) => {
        b.classList.toggle('filter-btn--active', b.dataset.filter === state.filter);
      });
      renderDirectory();
    });
  });

  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderDirectory();
  });

  document.getElementById('sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderDirectory();
  });

  // Export JSON Backup
  document.getElementById('exportBtn').addEventListener('click', () => {
    const dataStr = JSON.stringify(
      {
        contacts: state.contacts,
        batchSize: state.batchSize,
        weeklyIds: state.weeklyIds,
        exportedAt: new Date().toISOString(),
      },
      null,
      2
    );
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `keep-in-touch-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup exported!');
  });

  // Import JSON Backup
  document.getElementById('importInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = R.sanitizeImportedState(JSON.parse(reader.result));
        state.contacts = parsed.contacts;
        state.batchSize = parsed.batchSize;
        state.weeklyIds = parsed.weeklyIds;
        pruneWeeklyIds();
        saveState();
        render();
        showToast(`Imported ${state.contacts.length} contacts.`);
      } catch {
        showToast('Could not read that backup file.');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  // Clear All Data
  document.getElementById('clearAllBtn').addEventListener('click', () => {
    openConfirm(
      'Clear all data?',
      'This removes all contacts (including sample data) from your browser. You can export a backup first if you want.',
      () => {
        state.contacts = [];
        state.weeklyIds = [];
        saveState();
        render();
        showToast('All data cleared.');
      }
    );
  });

  // Initialize App
  loadState();
  render();
})();

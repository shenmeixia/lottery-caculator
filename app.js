(function () {
      const KEY_CATALOG = 'fc_ggl_catalog_v2';
      const KEY_DRAFT = 'fc_ggl_draft_v2';
      const KEY_HISTORY = 'fc_ggl_history_v2';

      // 福彩刮刮乐单张面值与每本张数对应关系
      const DENOMINATION_PACK_MAP = {
        '5': 100,
        '10': 50,
        '20': 25,
        '30': 20,
        '50': 20
      };
      const COMMON_PRICES = ['5', '10', '20', '30', '50'];

      function getTicketsPerBook(priceStr) {
        const key = String(Number(priceStr));
        if (DENOMINATION_PACK_MAP[key]) {
          return DENOMINATION_PACK_MAP[key];
        }
        const p = Number(priceStr);
        if (Number.isFinite(p) && p > 0) {
          return Math.max(1, Math.round(500 / p));
        }
        return 100;
      }

      const state = {
        items: [],
        history: [],
        activeDate: getTodayStr(),
        pendingConfirmAction: null,
        addBooksTargetId: null
      };

      // DOM refs
      const rowsContainer = document.getElementById('lotteryRowsContainer');
      const totalRevenueDisplay = document.getElementById('totalRevenueDisplay');
      const totalSoldDisplay = document.getElementById('totalSoldDisplay');
      const savedCountDisplay = document.getElementById('savedCountDisplay');
      const savedStatusBadge = document.getElementById('savedStatusBadge');
      const savedStatusText = document.getElementById('savedStatusText');
      const todayDateLabel = document.getElementById('todayDateLabel');
      const carryOverBtn = document.getElementById('carryOverBtn');
      const resetStockBtn = document.getElementById('resetStockBtn');
      const addRowBtn = document.getElementById('addRowBtn');
      const saveSettlementBtn = document.getElementById('saveSettlementBtn');
      const copySummaryBtn = document.getElementById('copySummaryBtn');
      const historyList = document.getElementById('historyList');
      const historyEmpty = document.getElementById('historyEmpty');
      const historyCountBadge = document.getElementById('historyCountBadge');
      const clearHistoryBtn = document.getElementById('clearHistoryBtn');

      const addBooksModal = document.getElementById('addBooksModal');
      const addBooksSubtitle = document.getElementById('addBooksSubtitle');
      const addBooksInput = document.getElementById('addBooksInput');
      const addBooksCancelBtn = document.getElementById('addBooksCancelBtn');
      const addBooksConfirmBtn = document.getElementById('addBooksConfirmBtn');

      const confirmModal = document.getElementById('confirmModal');
      const confirmTitle = document.getElementById('confirmTitle');
      const confirmMessage = document.getElementById('confirmMessage');
      const confirmCancelBtn = document.getElementById('confirmCancelBtn');
      const confirmOkBtn = document.getElementById('confirmOkBtn');
      const toastEl = document.getElementById('toast');

      let toastTimer = null;

      function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.remove('opacity-0');
        toastEl.classList.add('opacity-100');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          toastEl.classList.remove('opacity-100');
          toastEl.classList.add('opacity-0');
        }, 2000);
      }

      function genId() {
        return 'ggl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      }

      function getTodayStr() {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }

      function escapeHtml(str) {
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function formatMoney(cents) {
        return (cents / 100).toLocaleString('zh-CN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
      }

      function parsePriceToCents(priceStr) {
        const num = Number(priceStr);
        if (!Number.isFinite(num) || num <= 0) return 0;
        return Math.round(num * 100);
      }

      function parseNonNegInt(val) {
        const s = String(val === undefined || val === null ? '' : val).trim();
        if (s === '') return { empty: true, value: 0, valid: true };
        const n = Number(s);
        if (!Number.isInteger(n) || n < 0) return { empty: false, value: 0, valid: false };
        return { empty: false, value: n, valid: true };
      }

      function calcRow(item) {
        const perBook = item.perBook || getTicketsPerBook(item.price);
        const ib = parseNonNegInt(item.initBooks);
        const it = parseNonNegInt(item.initTickets);
        const rb = parseNonNegInt(item.remBooks);
        const rt = parseNonNegInt(item.remTickets);

        if (!ib.valid || !it.valid || !rb.valid || !rt.valid) {
          return { ready: false, error: '本数和张数须为非负整数', initTotal: 0, remTotal: 0, sold: 0, revenueCents: 0 };
        }

        const hasInit = !(ib.empty && it.empty);
        const hasRem = !(rb.empty && rt.empty);
        const initTotal = ib.value * perBook + it.value;
        const remTotal = rb.value * perBook + rt.value;

        if (!hasInit || !hasRem) {
          return { ready: false, error: null, initTotal, remTotal, sold: 0, revenueCents: 0 };
        }

        if (remTotal > initTotal) {
          return { ready: false, error: '剩余总张数不能大于初始总张数', initTotal, remTotal, sold: 0, revenueCents: 0 };
        }

        const sold = initTotal - remTotal;
        const priceCents = parsePriceToCents(item.price);
        return {
          ready: true,
          error: null,
          initTotal,
          remTotal,
          sold,
          revenueCents: sold * priceCents
        };
      }

      // Storage
      function loadData() {
        let catalog = [];
        let draftObj = {};
        let history = [];

        try {
          const rawCat = localStorage.getItem(KEY_CATALOG);
          if (rawCat) catalog = JSON.parse(rawCat);
        } catch (e) {}

        try {
          const rawDraft = localStorage.getItem(KEY_DRAFT);
          if (rawDraft) draftObj = JSON.parse(rawDraft);
        } catch (e) {}

        try {
          const rawHist = localStorage.getItem(KEY_HISTORY);
          if (rawHist) history = JSON.parse(rawHist);
        } catch (e) {}

        state.history = Array.isArray(history) ? history : [];
        const today = getTodayStr();
        state.activeDate = today;

        const draftDate = draftObj && draftObj._date ? draftObj._date : null;
        const draftItems = (draftObj && draftObj.items) ? draftObj.items : (draftObj || {});
        const latestHist = state.history.length > 0 ? state.history[0] : null;
        const shouldAutoCarryOver = Boolean(
          latestHist &&
          latestHist.date &&
          latestHist.date < today &&
          draftDate !== today
        );

        if (Array.isArray(catalog) && catalog.length > 0) {
          state.items = catalog.map((c) => {
            const perBook = c.perBook || getTicketsPerBook(c.price);
            if (shouldAutoCarryOver) {
              const match = latestHist.items.find((h) => h.id === c.id || h.name === c.name);
              if (match) {
                return {
                  id: c.id,
                  name: c.name,
                  price: String(c.price),
                  perBook,
                  initBooks: String(match.remBooks !== undefined ? match.remBooks : 0),
                  initTickets: String(match.remTickets !== undefined ? match.remTickets : 0),
                  remBooks: '',
                  remTickets: '',
                  lockedMeta: true
                };
              }
            }
            const d = draftItems && draftItems[c.id] ? draftItems[c.id] : {};
            return {
              id: c.id,
              name: c.name,
              price: String(c.price),
              perBook,
              initBooks: d.initBooks !== undefined ? d.initBooks : '',
              initTickets: d.initTickets !== undefined ? d.initTickets : '',
              remBooks: d.remBooks !== undefined ? d.remBooks : '',
              remTickets: d.remTickets !== undefined ? d.remTickets : '',
              lockedMeta: true
            };
          });

          if (shouldAutoCarryOver) {
            saveDraft();
          }
        } else {
          state.items = [
            {
              id: genId(),
              name: '',
              price: '10',
              perBook: 50,
              initBooks: '',
              initTickets: '',
              remBooks: '',
              remTickets: '',
              lockedMeta: false
            }
          ];
        }
      }

      function checkNewDayRollover() {
        const today = getTodayStr();
        if (today === state.activeDate) return;
        state.activeDate = today;
        todayDateLabel.textContent = today;
        const latestHist = state.history.length > 0 ? state.history[0] : null;
        if (latestHist && latestHist.date && latestHist.date < today) {
          let applied = 0;
          state.items.forEach((it) => {
            const match = latestHist.items.find((h) => h.id === it.id || h.name === it.name.trim());
            if (match) {
              it.initBooks = String(match.remBooks !== undefined ? match.remBooks : 0);
              it.initTickets = String(match.remTickets !== undefined ? match.remTickets : 0);
              it.remBooks = '';
              it.remTickets = '';
              applied++;
            }
          });
          if (applied > 0) {
            saveDraft();
            renderRows();
            showToast('已进入新的一天，自动沿用上次剩余库存');
          }
        }
      }

      function saveCatalog() {
        const validCatalog = state.items
          .filter((it) => it.name.trim() !== '' && it.price !== '' && Number(it.price) > 0)
          .map((it) => ({
            id: it.id,
            name: it.name.trim(),
            price: String(it.price),
            perBook: it.perBook || getTicketsPerBook(it.price)
          }));
        try {
          localStorage.setItem(KEY_CATALOG, JSON.stringify(validCatalog));
        } catch (e) {}
        return validCatalog.length;
      }

      function saveDraft() {
        const itemsMap = {};
        state.items.forEach((it) => {
          itemsMap[it.id] = {
            initBooks: it.initBooks,
            initTickets: it.initTickets,
            remBooks: it.remBooks,
            remTickets: it.remTickets
          };
        });
        try {
          localStorage.setItem(KEY_DRAFT, JSON.stringify({
            _date: getTodayStr(),
            items: itemsMap
          }));
        } catch (e) {}
      }

      function saveHistory() {
        try {
          localStorage.setItem(KEY_HISTORY, JSON.stringify(state.history.slice(0, 60)));
        } catch (e) {}
      }

      function updateSummary() {
        let totalCents = 0;
        let totalSold = 0;

        state.items.forEach((it) => {
          const res = calcRow(it);
          if (res.ready) {
            totalCents += res.revenueCents;
            totalSold += res.sold;
          }

          const rowEl = rowsContainer.querySelector(`[data-row-id="${it.id}"]`);
          if (rowEl) {
            const initTotalEl = rowEl.querySelector('.row-init-total');
            const remTotalEl = rowEl.querySelector('.row-rem-total');
            const soldEl = rowEl.querySelector('.row-sold');
            const revEl = rowEl.querySelector('.row-revenue');
            const errEl = rowEl.querySelector('.row-error');
            const perBookBadge = rowEl.querySelector('.row-per-book');

            if (perBookBadge) {
              perBookBadge.textContent = `${it.perBook}张/本`;
            }

            if (initTotalEl) initTotalEl.textContent = `共 ${res.initTotal} 张`;
            if (remTotalEl) remTotalEl.textContent = `共 ${res.remTotal} 张`;

            if (res.error) {
              soldEl.textContent = '--';
              revEl.textContent = '--';
              errEl.textContent = res.error;
              errEl.classList.remove('hidden');
            } else {
              errEl.classList.add('hidden');
              soldEl.textContent = res.ready ? `售出 ${res.sold} 张` : '售出 0 张';
              revEl.textContent = `¥${formatMoney(res.revenueCents)}`;
            }
          }
        });

        totalRevenueDisplay.textContent = formatMoney(totalCents);
        totalSoldDisplay.textContent = totalSold.toLocaleString('zh-CN');

        const savedCount = state.items.filter((it) => it.lockedMeta && it.name.trim() !== '').length;
        savedCountDisplay.textContent = String(savedCount);

        if (savedCount > 0) {
          savedStatusText.textContent = `已记忆 ${savedCount} 个彩种`;
          savedStatusBadge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70';
        } else {
          savedStatusText.textContent = '待添加彩种';
          savedStatusBadge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/70';
        }

        if (state.history.length > 0 && savedCount > 0) {
          carryOverBtn.classList.remove('hidden');
        } else {
          carryOverBtn.classList.add('hidden');
        }
      }

      function renderRows() {
        rowsContainer.innerHTML = state.items.map((item) => {
          const res = calcRow(item);
          const metaReadonly = item.lockedMeta;
          const isCommon = COMMON_PRICES.includes(String(Number(item.price)));

          return `
            <div data-row-id="${item.id}" class="p-4 sm:px-6 sm:py-4 hover:bg-slate-50/40 transition-colors">
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start lg:items-center">

                <!-- Name & Denomination -->
                <div class="lg:col-span-3">
                  ${metaReadonly ? `
                    <div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-100/80 border border-slate-200/70">
                      <div class="min-w-0">
                        <div class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(item.name)}</div>
                        <div class="text-xs text-slate-500 tabular-nums mt-0.5">
                          面值 ¥${escapeHtml(item.price)} · <span class="row-per-book font-medium text-slate-700">${item.perBook}张/本</span>
                        </div>
                      </div>
                      <button type="button" data-action="edit-meta" data-id="${item.id}"
                        class="shrink-0 text-xs font-medium text-indigo-600 hover:text-indigo-800 px-1.5 py-1">
                        修改
                      </button>
                    </div>
                  ` : `
                    <div class="space-y-2">
                      <input type="text" data-field="name" data-id="${item.id}" value="${escapeHtml(item.name)}"
                        placeholder="彩种名称（如：喜相逢）"
                        class="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm bg-white" />
                      <div class="flex items-center gap-1.5">
                        <select data-field="priceSelect" data-id="${item.id}"
                          class="flex-1 min-w-0 px-2 py-1.5 rounded-xl border border-slate-300 focus:border-rose-500 outline-none text-xs bg-white tabular-nums">
                          ${COMMON_PRICES.map((p) => `<option value="${p}" ${String(Number(item.price)) === p ? 'selected' : ''}>${p}元</option>`).join('')}
                          <option value="custom" ${!isCommon ? 'selected' : ''}>自定义</option>
                        </select>
                        ${!isCommon ? `
                          <input type="number" step="0.01" min="0.01" data-field="price" data-id="${item.id}" value="${escapeHtml(item.price)}"
                            placeholder="元"
                            class="w-16 px-2 py-1.5 rounded-xl border border-slate-300 focus:border-rose-500 outline-none text-xs tabular-nums bg-white" />
                        ` : ''}
                        <div class="relative w-24 shrink-0">
                          <input type="number" step="1" min="1" inputmode="numeric" data-field="perBook" data-id="${item.id}" value="${escapeHtml(item.perBook)}"
                            class="w-full pl-2 pr-9 py-1.5 rounded-xl border border-slate-300 focus:border-rose-500 outline-none text-xs tabular-nums bg-white" />
                          <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 pointer-events-none">张/本</span>
                        </div>
                      </div>
                    </div>
                  `}
                </div>

                <!-- Initial Stock (Books + Tickets + Quick Add) -->
                <div class="lg:col-span-4">
                  <div class="flex items-center justify-between mb-1 lg:hidden">
                    <span class="text-xs font-medium text-slate-500">今日初始库存</span>
                    <span class="row-init-total text-[11px] text-slate-400 tabular-nums">共 ${res.initTotal} 张</span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <div class="relative flex-1">
                      <input type="number" step="1" min="0" inputmode="numeric" data-field="initBooks" data-id="${item.id}" value="${escapeHtml(item.initBooks)}"
                        placeholder="0"
                        class="w-full pl-2.5 pr-7 py-2 rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm tabular-nums bg-white" />
                      <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">本</span>
                    </div>
                    <div class="relative flex-1">
                      <input type="number" step="1" min="0" inputmode="numeric" data-field="initTickets" data-id="${item.id}" value="${escapeHtml(item.initTickets)}"
                        placeholder="0"
                        class="w-full pl-2.5 pr-7 py-2 rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm tabular-nums bg-white" />
                      <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">张</span>
                    </div>
                    <button type="button" data-action="open-add-books" data-id="${item.id}" title="增加本数"
                      class="shrink-0 px-2.5 py-2 rounded-xl text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70 transition-colors">
                      +本
                    </button>
                  </div>
                  <div class="hidden lg:block row-init-total text-[11px] text-slate-400 tabular-nums mt-1">共 ${res.initTotal} 张</div>
                </div>

                <!-- Remaining Stock (Books + Tickets) -->
                <div class="lg:col-span-3">
                  <div class="flex items-center justify-between mb-1 lg:hidden">
                    <span class="text-xs font-medium text-slate-500">今日剩余库存</span>
                    <span class="row-rem-total text-[11px] text-slate-400 tabular-nums">共 ${res.remTotal} 张</span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <div class="relative flex-1">
                      <input type="number" step="1" min="0" inputmode="numeric" data-field="remBooks" data-id="${item.id}" value="${escapeHtml(item.remBooks)}"
                        placeholder="待填"
                        class="w-full pl-2.5 pr-7 py-2 rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm tabular-nums bg-white" />
                      <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">本</span>
                    </div>
                    <div class="relative flex-1">
                      <input type="number" step="1" min="0" inputmode="numeric" data-field="remTickets" data-id="${item.id}" value="${escapeHtml(item.remTickets)}"
                        placeholder="待填"
                        class="w-full pl-2.5 pr-7 py-2 rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm tabular-nums bg-white" />
                      <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">张</span>
                    </div>
                  </div>
                  <div class="hidden lg:block row-rem-total text-[11px] text-slate-400 tabular-nums mt-1">共 ${res.remTotal} 张</div>
                </div>

                <!-- Sold & Revenue & Actions -->
                <div class="lg:col-span-2 flex items-center justify-between lg:flex-col lg:items-end gap-1.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                  <div class="flex items-center gap-2 lg:flex-col lg:items-end lg:gap-0.5">
                    <span class="row-sold text-xs font-medium text-slate-500 tabular-nums">${res.ready ? `售出 ${res.sold} 张` : '售出 0 张'}</span>
                    <span class="row-revenue text-base font-bold text-rose-600 tabular-nums">¥${formatMoney(res.revenueCents)}</span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    ${!metaReadonly ? `
                      <button type="button" data-action="lock-meta" data-id="${item.id}"
                        class="px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70">
                        记住
                      </button>
                    ` : ''}
                    <button type="button" data-action="delete-row" data-id="${item.id}" title="删除此彩种" aria-label="删除此彩种"
                      class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors">
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                        <path d="M10 11v6M14 11v6"></path>
                      </svg>
                    </button>
                  </div>
                </div>

              </div>
              <p class="row-error ${res.error ? '' : 'hidden'} text-xs text-rose-600 mt-2 font-medium">${res.error || ''}</p>
            </div>
          `;
        }).join('');

        updateSummary();
      }

      function renderHistory() {
        historyCountBadge.textContent = String(state.history.length);
        clearHistoryBtn.disabled = state.history.length === 0;

        if (state.history.length === 0) {
          historyList.innerHTML = '';
          historyList.classList.add('hidden');
          historyEmpty.classList.remove('hidden');
          return;
        }

        historyEmpty.classList.add('hidden');
        historyList.classList.remove('hidden');

        historyList.innerHTML = state.history.map((rec, idx) => {
          const itemsHtml = rec.items.map((it) => `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/90 text-xs text-slate-700 tabular-nums">
              <span class="font-medium text-slate-800">${escapeHtml(it.name)}</span>
              <span class="text-slate-400">·</span>
              <span>${it.sold} 张</span>
            </span>
          `).join('');
          return `
            <div class="px-4 sm:px-6 py-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="min-w-0 space-y-2.5">
                <div class="flex items-center gap-2.5">
                  <span class="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums">${escapeHtml(rec.date)}</span>
                  <span class="text-xs text-slate-400 tabular-nums">${escapeHtml(rec.time || '')}</span>
                </div>
                <div class="flex flex-wrap gap-2">
                  ${itemsHtml}
                </div>
              </div>
              <div class="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-1 sm:pt-0">
                <span class="text-base font-bold text-rose-600 tabular-nums">¥${formatMoney(rec.totalCents)}</span>
                <button type="button" data-delete-history="${idx}" class="text-xs text-slate-400 hover:text-rose-600 transition-colors px-1 py-0.5">
                  删除
                </button>
              </div>
            </div>
          `;
        }).join('');
      }

      function openConfirm(title, message, onConfirm) {
        confirmTitle.textContent = title;
        confirmMessage.textContent = message;
        state.pendingConfirmAction = onConfirm;
        confirmModal.classList.remove('hidden');
        confirmModal.classList.add('flex');
      }

      function closeConfirm() {
        confirmModal.classList.add('hidden');
        confirmModal.classList.remove('flex');
        state.pendingConfirmAction = null;
      }

      function openAddBooksModal(item) {
        state.addBooksTargetId = item.id;
        addBooksSubtitle.textContent = `${item.name || '未命名彩种'}（${item.perBook}张/本）`;
        addBooksInput.value = '1';
        addBooksModal.classList.remove('hidden');
        addBooksModal.classList.add('flex');
        addBooksInput.focus();
      }

      function closeAddBooksModal() {
        addBooksModal.classList.add('hidden');
        addBooksModal.classList.remove('flex');
        state.addBooksTargetId = null;
      }

      function addBooksToItem(item, deltaBooks) {
        const current = parseNonNegInt(item.initBooks);
        const base = current.valid ? current.value : 0;
        item.initBooks = String(base + deltaBooks);
        saveDraft();
        renderRows();
        showToast(`初始库存已增加 ${deltaBooks} 本`);
      }

      // Row input events
      rowsContainer.addEventListener('input', (e) => {
        const input = e.target.closest('input[data-field]');
        if (!input) return;
        const id = input.dataset.id;
        const field = input.dataset.field;
        const item = state.items.find((it) => it.id === id);
        if (!item) return;

        if (field === 'perBook') {
          const n = Number(input.value);
          item.perBook = (Number.isInteger(n) && n > 0) ? n : 1;
        } else {
          item[field] = input.value;
          if (field === 'price') {
            item.perBook = getTicketsPerBook(input.value);
          }
        }
        if (['initBooks', 'initTickets', 'remBooks', 'remTickets'].includes(field)) {
          saveDraft();
        }
        updateSummary();
      });

      rowsContainer.addEventListener('change', (e) => {
        const select = e.target.closest('select[data-field="priceSelect"]');
        if (!select) return;
        const id = select.dataset.id;
        const item = state.items.find((it) => it.id === id);
        if (!item) return;

        if (select.value === 'custom') {
          item.price = '';
          item.perBook = 100;
        } else {
          item.price = select.value;
          item.perBook = getTicketsPerBook(select.value);
        }
        renderRows();
      });

      // Row button events
      rowsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        const idx = state.items.findIndex((it) => it.id === id);
        if (idx === -1) return;
        const item = state.items[idx];

        if (action === 'edit-meta') {
          item.lockedMeta = false;
          renderRows();
        } else if (action === 'lock-meta') {
          if (item.name.trim() === '' || item.price === '' || Number(item.price) <= 0) {
            showToast('请先填写彩种名称和有效面值');
            return;
          }
          item.name = item.name.trim();
          const pb = Number(item.perBook);
          item.perBook = (Number.isInteger(pb) && pb > 0) ? pb : getTicketsPerBook(item.price);
          item.lockedMeta = true;
          saveCatalog();
          renderRows();
          showToast(`已记住「${item.name}」`);
        } else if (action === 'open-add-books') {
          openAddBooksModal(item);
        } else if (action === 'delete-row') {
          const doDelete = () => {
            state.items.splice(idx, 1);
            if (state.items.length === 0) {
              state.items.push({
                id: genId(),
                name: '',
                price: '10',
                perBook: 50,
                initBooks: '',
                initTickets: '',
                remBooks: '',
                remTickets: '',
                lockedMeta: false
              });
            }
            saveCatalog();
            saveDraft();
            renderRows();
            showToast('已删除该彩种');
          };
          if (item.lockedMeta && item.name.trim() !== '') {
            openConfirm('删除已记忆彩种', `确定要删除「${item.name}」吗？`, doDelete);
          } else {
            doDelete();
          }
        }
      });

      // Add new lottery row
      addRowBtn.addEventListener('click', () => {
        state.items.push({
          id: genId(),
          name: '',
          price: '10',
          perBook: 50,
          initBooks: '',
          initTickets: '',
          remBooks: '',
          remTickets: '',
          lockedMeta: false
        });
        renderRows();
      });

      // Reset stock inputs
      resetStockBtn.addEventListener('click', () => {
        state.items.forEach((it) => {
          it.initBooks = '';
          it.initTickets = '';
          it.remBooks = '';
          it.remTickets = '';
        });
        saveDraft();
        renderRows();
        showToast('已清空库存输入');
      });

      // Carry over last remaining stock (books + tickets)
      carryOverBtn.addEventListener('click', () => {
        if (state.history.length === 0) return;
        const latest = state.history[0];
        let applied = 0;
        state.items.forEach((it) => {
          const match = latest.items.find((h) => h.id === it.id || h.name === it.name.trim());
          if (match) {
            it.initBooks = String(match.remBooks !== undefined ? match.remBooks : 0);
            it.initTickets = String(match.remTickets !== undefined ? match.remTickets : 0);
            it.remBooks = '';
            it.remTickets = '';
            applied++;
          }
        });
        if (applied > 0) {
          saveDraft();
          renderRows();
          showToast(`已沿用上次剩余库存（${applied} 个彩种）`);
        } else {
          showToast('没有匹配到上次的彩种库存');
        }
      });

      // Save catalog & settlement
      saveSettlementBtn.addEventListener('click', () => {
        const settledItems = [];
        let totalCents = 0;
        let totalSold = 0;
        let hasError = false;

        state.items.forEach((it) => {
          const hasName = it.name.trim() !== '';
          const hasPrice = it.price !== '' && Number(it.price) > 0;
          if (hasName && hasPrice) {
            it.name = it.name.trim();
            const pb = Number(it.perBook);
            it.perBook = (Number.isInteger(pb) && pb > 0) ? pb : getTicketsPerBook(it.price);
            it.lockedMeta = true;
          }

          const res = calcRow(it);
          if (res.error) {
            hasError = true;
          } else if (res.ready && hasName && hasPrice) {
            const rb = parseNonNegInt(it.remBooks);
            const rt = parseNonNegInt(it.remTickets);
            const ib = parseNonNegInt(it.initBooks);
            const itk = parseNonNegInt(it.initTickets);
            totalCents += res.revenueCents;
            totalSold += res.sold;
            settledItems.push({
              id: it.id,
              name: it.name,
              price: it.price,
              perBook: it.perBook,
              initBooks: ib.value,
              initTickets: itk.value,
              remBooks: rb.value,
              remTickets: rt.value,
              sold: res.sold,
              revenueCents: res.revenueCents
            });
          }
        });

        if (hasError) {
          showToast('请先修正标红的库存错误');
          return;
        }

        const savedCount = saveCatalog();
        if (savedCount === 0) {
          showToast('请至少填写一个彩种名称和面值');
          return;
        }

        if (settledItems.length === 0) {
          renderRows();
          showToast('已保存彩种与面值');
          return;
        }

        const now = new Date();
        const timeStr = now.toTimeString().slice(0, 5);
        state.history.unshift({
          date: getTodayStr(),
          time: timeStr,
          totalSold,
          totalCents,
          items: settledItems
        });
        saveHistory();
        saveDraft();
        renderRows();
        renderHistory();
        showToast(`已保存并记录今日营业额 ¥${formatMoney(totalCents)}`);
      });

      // Copy summary
      copySummaryBtn.addEventListener('click', () => {
        const lines = [`【福彩刮刮乐营业额】${getTodayStr()}`];
        let totalCents = 0;
        let totalSold = 0;

        state.items.forEach((it) => {
          const res = calcRow(it);
          if (res.ready && it.name.trim() !== '') {
            totalCents += res.revenueCents;
            totalSold += res.sold;
            const ib = parseNonNegInt(it.initBooks).value;
            const itk = parseNonNegInt(it.initTickets).value;
            const rb = parseNonNegInt(it.remBooks).value;
            const rt = parseNonNegInt(it.remTickets).value;
            lines.push(`- ${it.name.trim()}（¥${it.price}）：初始 ${ib}本${itk}张 / 剩余 ${rb}本${rt}张 / 售出 ${res.sold}张 = ¥${formatMoney(res.revenueCents)}`);
          }
        });

        if (lines.length === 1) {
          showToast('暂无可复制的有效计算结果');
          return;
        }

        lines.push(`合计售出：${totalSold} 张`);
        lines.push(`今日总营业额：¥${formatMoney(totalCents)}`);
        const text = lines.join('\n');

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showToast('已复制今日汇总')).catch(() => fallbackCopy(text));
        } else {
          fallbackCopy(text);
        }
      });

      function fallbackCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          showToast('已复制今日汇总');
        } catch (e) {
          showToast('复制失败');
        }
        document.body.removeChild(ta);
      }

      // Add books modal handlers
      document.querySelectorAll('[data-quick-books]').forEach((btn) => {
        btn.addEventListener('click', () => {
          addBooksInput.value = btn.dataset.quickBooks;
        });
      });

      addBooksCancelBtn.addEventListener('click', closeAddBooksModal);
      addBooksConfirmBtn.addEventListener('click', () => {
        const item = state.items.find((it) => it.id === state.addBooksTargetId);
        const delta = Number(addBooksInput.value);
        if (!item || !Number.isInteger(delta) || delta <= 0) {
          showToast('请输入大于 0 的整数本数');
          return;
        }
        closeAddBooksModal();
        addBooksToItem(item, delta);
      });

      // History delete & clear
      historyList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-delete-history]');
        if (!btn) return;
        const idx = Number(btn.dataset.deleteHistory);
        state.history.splice(idx, 1);
        saveHistory();
        renderHistory();
        updateSummary();
        showToast('已删除该条记录');
      });

      clearHistoryBtn.addEventListener('click', () => {
        openConfirm('清空历史记录', '确定要清空所有历史营业额记录吗？', () => {
          state.history = [];
          saveHistory();
          renderHistory();
          updateSummary();
          showToast('已清空历史记录');
        });
      });

      confirmCancelBtn.addEventListener('click', closeConfirm);
      confirmOkBtn.addEventListener('click', () => {
        const fn = state.pendingConfirmAction;
        closeConfirm();
        if (fn) fn();
      });

      // Listen for day change if tab stays open overnight
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkNewDayRollover();
      });
      window.addEventListener('focus', checkNewDayRollover);

      // Init
      todayDateLabel.textContent = getTodayStr();
      loadData();
      renderRows();
      renderHistory();
    })();

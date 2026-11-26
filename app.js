(function () {
      const KEY_CATALOG = 'lottery_shop_catalog_v1';
      const KEY_DRAFT = 'lottery_shop_draft_v1';
      const KEY_HISTORY = 'lottery_shop_history_v1';

      // State
      const state = {
        // Each item: { id, name, price, initialStock, remainingStock, lockedMeta }
        items: [],
        history: [],
        pendingConfirmAction: null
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
        return 'lot_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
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
        if (!Number.isFinite(num) || num < 0) return 0;
        return Math.round(num * 100);
      }

      function calcRow(item) {
        const initRaw = String(item.initialStock).trim();
        const remRaw = String(item.remainingStock).trim();
        if (initRaw === '' || remRaw === '') {
          return { ready: false, error: null, sold: 0, revenueCents: 0 };
        }
        const init = Number(initRaw);
        const rem = Number(remRaw);
        if (!Number.isInteger(init) || init < 0 || !Number.isInteger(rem) || rem < 0) {
          return { ready: false, error: '库存须为非负整数', sold: 0, revenueCents: 0 };
        }
        if (rem > init) {
          return { ready: false, error: '剩余库存不能大于初始库存', sold: 0, revenueCents: 0 };
        }
        const sold = init - rem;
        const priceCents = parsePriceToCents(item.price);
        return {
          ready: true,
          error: null,
          sold,
          revenueCents: sold * priceCents
        };
      }

      // Storage helpers
      function loadData() {
        let catalog = [];
        let draft = {};
        let history = [];

        try {
          const rawCat = localStorage.getItem(KEY_CATALOG);
          if (rawCat) catalog = JSON.parse(rawCat);
        } catch (e) {}

        try {
          const rawDraft = localStorage.getItem(KEY_DRAFT);
          if (rawDraft) draft = JSON.parse(rawDraft);
        } catch (e) {}

        try {
          const rawHist = localStorage.getItem(KEY_HISTORY);
          if (rawHist) history = JSON.parse(rawHist);
        } catch (e) {}

        state.history = Array.isArray(history) ? history : [];

        if (Array.isArray(catalog) && catalog.length > 0) {
          // Subsequent visit: load saved lottery names & prices!
          state.items = catalog.map((c) => {
            const d = draft && draft[c.id] ? draft[c.id] : {};
            return {
              id: c.id,
              name: c.name,
              price: c.price,
              initialStock: d.initialStock !== undefined ? d.initialStock : '',
              remainingStock: d.remainingStock !== undefined ? d.remainingStock : '',
              lockedMeta: true
            };
          });
        } else {
          // First visit: start with one blank editable row
          state.items = [
            {
              id: genId(),
              name: '',
              price: '',
              initialStock: '',
              remainingStock: '',
              lockedMeta: false
            }
          ];
        }
      }

      function saveCatalog() {
        const validCatalog = state.items
          .filter((it) => it.name.trim() !== '' && it.price !== '' && Number(it.price) >= 0)
          .map((it) => ({
            id: it.id,
            name: it.name.trim(),
            price: String(it.price)
          }));
        try {
          localStorage.setItem(KEY_CATALOG, JSON.stringify(validCatalog));
        } catch (e) {}
        return validCatalog.length;
      }

      function saveDraft() {
        const draft = {};
        state.items.forEach((it) => {
          draft[it.id] = {
            initialStock: it.initialStock,
            remainingStock: it.remainingStock
          };
        });
        try {
          localStorage.setItem(KEY_DRAFT, JSON.stringify(draft));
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
          // Update row-level display without full re-render to preserve input focus
          const rowEl = rowsContainer.querySelector(`[data-row-id="${it.id}"]`);
          if (rowEl) {
            const soldEl = rowEl.querySelector('.row-sold');
            const revEl = rowEl.querySelector('.row-revenue');
            const errEl = rowEl.querySelector('.row-error');
            if (res.error) {
              soldEl.textContent = '--';
              revEl.textContent = '--';
              errEl.textContent = res.error;
              errEl.classList.remove('hidden');
            } else {
              errEl.classList.add('hidden');
              soldEl.textContent = res.ready ? `${res.sold} 张` : '0 张';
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

        // Show carry-over button if we have at least one history entry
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

          return `
            <div data-row-id="${item.id}" class="p-4 sm:px-6 sm:py-4 hover:bg-slate-50/50 transition-colors">
              <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <!-- Name -->
                <div class="md:col-span-3">
                  <label class="block md:hidden text-[11px] font-medium text-slate-500 mb-1">彩种名称</label>
                  ${metaReadonly ? `
                    <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200/70">
                      <span class="font-semibold text-sm text-slate-900 truncate">${escapeHtml(item.name)}</span>
                      <button type="button" data-action="edit-meta" data-id="${item.id}" title="修改彩种名称或单价"
                        class="shrink-0 text-[11px] font-medium text-indigo-600 hover:text-indigo-800">
                        修改
                      </button>
                    </div>
                  ` : `
                    <input type="text" data-field="name" data-id="${item.id}" value="${escapeHtml(item.name)}"
                      placeholder="如：顶呱刮 10元"
                      class="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm bg-white" />
                  `}
                </div>

                <!-- Price -->
                <div class="md:col-span-2">
                  <label class="block md:hidden text-[11px] font-medium text-slate-500 mb-1">单价 (元)</label>
                  ${metaReadonly ? `
                    <div class="px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200/70 text-sm font-medium text-slate-700 tabular-nums">
                      ¥${escapeHtml(item.price)}
                    </div>
                  ` : `
                    <input type="number" step="0.01" min="0" data-field="price" data-id="${item.id}" value="${escapeHtml(item.price)}"
                      placeholder="单价(元)"
                      class="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm tabular-nums bg-white" />
                  `}
                </div>

                <!-- Initial Stock & Remaining Stock -->
                <div class="grid grid-cols-2 md:contents gap-2.5">
                  <div class="md:col-span-2">
                    <label class="block md:hidden text-[11px] font-medium text-slate-500 mb-1">今日初始库存</label>
                    <input type="number" step="1" min="0" inputmode="numeric" data-field="initialStock" data-id="${item.id}" value="${escapeHtml(item.initialStock)}"
                      placeholder="初始张数"
                      class="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm tabular-nums bg-white" />
                  </div>
                  <div class="md:col-span-2">
                    <label class="block md:hidden text-[11px] font-medium text-slate-500 mb-1">今日剩余库存</label>
                    <input type="number" step="1" min="0" inputmode="numeric" data-field="remainingStock" data-id="${item.id}" value="${escapeHtml(item.remainingStock)}"
                      placeholder="剩余张数"
                      class="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-sm tabular-nums bg-white" />
                  </div>
                </div>

                <!-- Sold & Revenue & Actions -->
                <div class="md:col-span-3 flex items-center justify-between md:grid md:grid-cols-3 gap-2 pt-1 md:pt-0 border-t md:border-t-0 border-slate-100">
                  <div class="md:col-span-1 text-left md:text-right">
                    <span class="md:hidden text-xs text-slate-400 mr-1">售出</span>
                    <span class="row-sold text-sm font-medium text-slate-600 tabular-nums">${res.ready ? `${res.sold} 张` : '0 张'}</span>
                  </div>
                  <div class="md:col-span-2 flex items-center justify-end gap-2.5">
                    <span class="row-revenue text-base font-bold text-emerald-700 tabular-nums">¥${formatMoney(res.revenueCents)}</span>
                    ${!metaReadonly ? `
                      <button type="button" data-action="lock-meta" data-id="${item.id}" title="保存此彩种"
                        class="px-2 py-1 rounded-lg text-[11px] font-medium bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70">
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
          const detailText = rec.items.map((it) => `${it.name}(售${it.sold}张 ¥${formatMoney(it.revenueCents)})`).join('、');
          return `
            <div class="px-4 sm:px-6 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums">${escapeHtml(rec.date)}</span>
                  <span class="text-xs text-slate-400 tabular-nums">${escapeHtml(rec.time || '')}</span>
                  <span class="text-xs text-slate-500 tabular-nums">共售 ${rec.totalSold} 张</span>
                </div>
                <p class="text-xs text-slate-500 mt-1 truncate" title="${escapeHtml(detailText)}">${escapeHtml(detailText)}</p>
              </div>
              <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                <span class="text-base font-bold text-emerald-700 tabular-nums">¥${formatMoney(rec.totalCents)}</span>
                <button type="button" data-delete-history="${idx}" class="text-xs text-slate-400 hover:text-rose-600 transition-colors">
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

      // Event delegation for row inputs
      rowsContainer.addEventListener('input', (e) => {
        const input = e.target.closest('input[data-field]');
        if (!input) return;
        const id = input.dataset.id;
        const field = input.dataset.field;
        const item = state.items.find((it) => it.id === id);
        if (!item) return;

        item[field] = input.value;
        if (field === 'initialStock' || field === 'remainingStock') {
          saveDraft();
        }
        updateSummary();
      });

      // Event delegation for row buttons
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
          if (item.name.trim() === '' || item.price === '' || Number(item.price) < 0) {
            showToast('请先填写有效的彩种名称和单价');
            return;
          }
          item.name = item.name.trim();
          item.lockedMeta = true;
          saveCatalog();
          renderRows();
          showToast(`已记住「${item.name}」`);
        } else if (action === 'delete-row') {
          const doDelete = () => {
            state.items.splice(idx, 1);
            if (state.items.length === 0) {
              state.items.push({
                id: genId(),
                name: '',
                price: '',
                initialStock: '',
                remainingStock: '',
                lockedMeta: false
              });
            }
            saveCatalog();
            saveDraft();
            renderRows();
            showToast('已删除该彩种');
          };
          if (item.lockedMeta && item.name.trim() !== '') {
            openConfirm('删除已记忆彩种', `确定要删除「${item.name}」吗？删除后下次打开不再自动显示该彩种。`, doDelete);
          } else {
            doDelete();
          }
        }
      });

      // Add new row
      addRowBtn.addEventListener('click', () => {
        state.items.push({
          id: genId(),
          name: '',
          price: '',
          initialStock: '',
          remainingStock: '',
          lockedMeta: false
        });
        renderRows();
      });

      // Reset stock inputs only
      resetStockBtn.addEventListener('click', () => {
        state.items.forEach((it) => {
          it.initialStock = '';
          it.remainingStock = '';
        });
        saveDraft();
        renderRows();
        showToast('已清空今日库存输入，彩种与单价已保留');
      });

      // Carry over last settlement's remaining stock as today's initial stock
      carryOverBtn.addEventListener('click', () => {
        if (state.history.length === 0) return;
        const latest = state.history[0];
        let applied = 0;
        state.items.forEach((it) => {
          const match = latest.items.find((h) => h.id === it.id || h.name === it.name.trim());
          if (match && match.remainingStock !== undefined) {
            it.initialStock = String(match.remainingStock);
            it.remainingStock = '';
            applied++;
          }
        });
        if (applied > 0) {
          saveDraft();
          renderRows();
          showToast(`已将上次剩余库存填入 ${applied} 个彩种的初始库存`);
        } else {
          showToast('没有匹配到上次的彩种库存');
        }
      });

      // Save catalog & record today's settlement
      saveSettlementBtn.addEventListener('click', () => {
        const settledItems = [];
        let totalCents = 0;
        let totalSold = 0;
        let hasError = false;

        state.items.forEach((it) => {
          const hasName = it.name.trim() !== '';
          const hasPrice = it.price !== '' && Number(it.price) >= 0;
          if (hasName && hasPrice) {
            it.name = it.name.trim();
            it.lockedMeta = true;
          }

          const res = calcRow(it);
          if (res.error) {
            hasError = true;
          } else if (res.ready && hasName && hasPrice) {
            totalCents += res.revenueCents;
            totalSold += res.sold;
            settledItems.push({
              id: it.id,
              name: it.name,
              price: it.price,
              initialStock: Number(it.initialStock),
              remainingStock: Number(it.remainingStock),
              sold: res.sold,
              revenueCents: res.revenueCents
            });
          }
        });

        if (hasError) {
          showToast('请先修正标红的库存输入错误');
          return;
        }

        const savedCount = saveCatalog();
        if (savedCount === 0) {
          showToast('请至少填写一个彩种名称和单价');
          return;
        }

        if (settledItems.length === 0) {
          renderRows();
          showToast('已保存彩种与单价！填写初始和剩余库存后可记录今日营业额');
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
        showToast(`已保存彩种，并记录今日营业额 ¥${formatMoney(totalCents)}`);
      });

      // Copy summary text
      copySummaryBtn.addEventListener('click', () => {
        const lines = [`【彩票店营业额汇总】${getTodayStr()}`];
        let totalCents = 0;
        let totalSold = 0;

        state.items.forEach((it) => {
          const res = calcRow(it);
          if (res.ready && it.name.trim() !== '') {
            totalCents += res.revenueCents;
            totalSold += res.sold;
            lines.push(`- ${it.name.trim()}（¥${it.price}）：初始 ${it.initialStock} / 剩余 ${it.remainingStock} / 售出 ${res.sold} 张 = ¥${formatMoney(res.revenueCents)}`);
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
        openConfirm('清空历史记录', '确定要清空所有历史营业额记录吗？（已记忆的彩种名称和单价不会受影响）', () => {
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

      // Init
      todayDateLabel.textContent = getTodayStr();
      loadData();
      renderRows();
      renderHistory();
    })();

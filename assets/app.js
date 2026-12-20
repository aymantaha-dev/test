/* ============================================================
   assets/app.js — منطق لوحة استهلاك الذكاء الاصطناعي
   JavaScript خالص، بدون أي مكتبات خارجية.
   ============================================================ */
(function () {
  'use strict';

  /* ================= الإعدادات ================= */
  const NS = 'http://www.w3.org/2000/svg';
  const PAGE_SIZE = 12;
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const DATA = window.AIUsageData || { MODELS: [], records: [], generatedAt: new Date().toISOString() };
  const RECORDS = (DATA.records || []).slice();
  const MODELS = (DATA.MODELS || []).slice();

  const MODEL_BY_ID = Object.create(null);
  MODELS.forEach(function (m) { MODEL_BY_ID[m.id] = m; });

  const RECORD_BY_ID = Object.create(null);
  RECORDS.forEach(function (r) { RECORD_BY_ID[r.id] = r; });

  const state = {
    filters: { model: 'all', from: '', to: '', q: '' },
    page: 1,
    sortKey: 'timestamp',
    sortDir: 'desc',
    chartMode: 'bars',
    filtered: []
  };

  const el = {};
  let lastFocused = null;

  /* ================= التنسيق ================= */
  const nfInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf4 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

  const dfDay = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: 'short' });
  // hourCycle: 'h23' بدلاً من hour12:false لتجنب طباعة منتصف الليل كـ 24:00 في بعض المتصفحات
  const dfFull = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dfShort = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  function fmtInt(n) { return nfInt.format(Math.round(n || 0)); }

  function fmtCompact(n) {
    const a = Math.abs(n);
    if (a >= 1e9) return nf1.format(n / 1e9) + 'B';
    if (a >= 1e6) return nf1.format(n / 1e6) + 'M';
    if (a >= 1e3) return nf1.format(n / 1e3) + 'k';
    return nfInt.format(n);
  }

  function fmtCost(n) {
    const v = n || 0;
    return v > 0 && v < 0.01 ? '$' + nf4.format(v) : '$' + nf2.format(v);
  }

  function fmtPct(v) { return nf1.format((v || 0) * 100) + '%'; }

  function fmtDuration(ms) {
    const v = ms || 0;
    return v < 1000 ? nfInt.format(v) + ' ms' : nf1.format(v / 1000) + ' ث';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function dayKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + da;
  }

  function lastSevenDays() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      out.push(d);
    }
    return out;
  }

  /* ================= الفلترة ================= */
  function applyFilters() {
    const f = state.filters;
    const from = f.from ? new Date(f.from + 'T00:00:00') : null;
    const to = f.to ? new Date(f.to + 'T23:59:59.999') : null;
    const q = String(f.q || '').trim().toLowerCase();

    // نطاق تاريخ معكوس => لا نتائج
    if (from && to && from > to) return [];

    return RECORDS.filter(function (r) {
      if (f.model !== 'all' && r.model !== f.model) return false;
      const t = new Date(r.timestamp);
      if (from && t < from) return false;
      if (to && t > to) return false;
      if (q) {
        const hay = (r.id + ' ' + r.modelName + ' ' + r.endpoint + ' ' + r.workspace + ' ' + r.status).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  /* ================= المؤشرات ================= */
  function animateNumber(node, to, formatter) {
    const from = Number(node.dataset.value || 0);
    node.dataset.value = String(to);

    if (REDUCED_MOTION || from === to) {
      node.textContent = formatter(to);
      return;
    }

    if (node._raf) cancelAnimationFrame(node._raf);
    const start = performance.now();
    const dur = 750;

    function step(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      node.textContent = formatter(from + (to - from) * eased);
      if (p < 1) node._raf = requestAnimationFrame(step);
    }
    node._raf = requestAnimationFrame(step);
  }

  function renderKPIs() {
    const list = state.filtered;
    let input = 0, output = 0, cache = 0, total = 0, cost = 0, latency = 0, errors = 0;

    list.forEach(function (r) {
      input += r.inputTokens;
      output += r.outputTokens;
      cache += r.cacheReadTokens;
      total += r.totalTokens;
      cost += r.cost;
      latency += r.latencyMs;
      if (r.status !== 'ok') errors += 1;
    });

    const n = list.length;
    const cacheHit = (input + cache) > 0 ? cache / (input + cache) : 0;
    const avgLatency = n > 0 ? latency / n : 0;
    const errorRate = n > 0 ? errors / n : 0;

    animateNumber(el.kpiTotal, total, fmtInt);
    animateNumber(el.kpiInput, input, fmtInt);
    animateNumber(el.kpiOutput, output, fmtInt);
    animateNumber(el.kpiCache, cacheHit, fmtPct);

    el.kpiCost.textContent = fmtCost(cost);
    el.kpiRequests.textContent = fmtInt(n);
    el.kpiLatency.textContent = fmtDuration(avgLatency);
    el.kpiError.textContent = fmtPct(errorRate);

    el.kpiTotalSub.textContent = n > 0
      ? 'من ' + fmtInt(n) + ' طلباً · ' + fmtCompact(total / n) + ' توكن/طلب'
      : 'لا توجد بيانات ضمن الفلترة الحالية';

    el.kpiInputSub.textContent = total > 0 ? fmtPct(input / total) + ' من إجمالي التوكنز' : '—';
    el.kpiOutputSub.textContent = total > 0 ? fmtPct(output / total) + ' من إجمالي التوكنز' : '—';
    el.kpiCacheSub.textContent = cache > 0 ? fmtCompact(cache) + ' توكن مقروء من الكاش' : 'لا يوجد استخدام للكاش';
    el.kpiCostSub.textContent = n > 0 ? 'متوسط ' + fmtCost(cost / n) + ' لكل طلب' : '—';
    el.kpiRequestsSub.textContent = n > 0 ? 'خلال الفترة المحددة' : '—';
    el.kpiLatencySub.textContent = n > 0
      ? 'أبطأ طلب: ' + fmtDuration(Math.max.apply(null, list.map(function (r) { return r.latencyMs; })))
      : '—';
    el.kpiErrorSub.textContent = n > 0 ? fmtInt(errors) + ' طلباً فاشلاً' : '—';
  }

  /* ================= الرسم البياني ================= */
  function svgEl(name, attrs, text) {
    const node = document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text != null) node.textContent = text;
    return node;
  }

  function niceMax(v) {
    if (!(v > 0)) return 10;
    const exp = Math.floor(Math.log10(v));
    const base = Math.pow(10, exp);
    const n = v / base;
    const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
    return mult * base;
  }

  function smoothPath(pts) {
    if (pts.length < 2) return '';
    let d = 'M ' + pts[0].x + ' ' + pts[0].y;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      d += ' C ' + cx + ' ' + p0.y + ', ' + cx + ' ' + p1.y + ', ' + p1.x + ' ' + p1.y;
    }
    return d;
  }

  function buildBuckets() {
    const days = lastSevenDays();
    const buckets = days.map(function (d) {
      return { date: d, key: dayKey(d), input: 0, output: 0, cache: 0, total: 0, requests: 0 };
    });
    const byKey = Object.create(null);
    buckets.forEach(function (b) { byKey[b.key] = b; });

    state.filtered.forEach(function (r) {
      const b = byKey[r.dayKey];
      if (!b) return;
      b.input += r.inputTokens;
      b.output += r.outputTokens;
      b.cache += r.cacheReadTokens;
      b.total += r.totalTokens;
      b.requests += 1;
    });

    return buckets;
  }

  function renderChart() {
    hideTip(); // لا تترك تلميحاً بأرقام قديمة بعد تغيير الفلاتر
    const svg = el.chart;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const W = 720, H = 280;
    const padL = 58, padR = 18, padT = 22, padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const buckets = buildBuckets();
    const maxTotal = Math.max.apply(null, buckets.map(function (b) { return b.total; }).concat([1]));
    const maxVal = niceMax(maxTotal);
    const slot = plotW / buckets.length;

    function y(v) { return padT + plotH - (v / maxVal) * plotH; }

    /* --- defs --- */
    const defs = svgEl('defs');
    function addGrad(id, color, from, to) {
      const g = svgEl('linearGradient', { id: id, x1: '0', y1: '0', x2: '0', y2: '1' });
      g.appendChild(svgEl('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': from }));
      g.appendChild(svgEl('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': to }));
      defs.appendChild(g);
    }
    addGrad('gInput', '#8b7cff', '1', '0.45');
    addGrad('gOutput', '#22d3ee', '1', '0.45');
    addGrad('gCache', '#34d399', '1', '0.45');
    addGrad('gArea', '#8b7cff', '0.42', '0.02');
    svg.appendChild(defs);

    /* --- الشبكة والمحور الرأسي --- */
    const TICKS = 4;
    for (let i = 0; i <= TICKS; i++) {
      const val = (maxVal / TICKS) * i;
      const yy = y(val);
      svg.appendChild(svgEl('line', {
        x1: padL, y1: yy, x2: padL + plotW, y2: yy, class: 'grid-line'
      }));
      svg.appendChild(svgEl('text', {
        x: padL - 10, y: yy + 4, 'text-anchor': 'end', class: 'axis-text'
      }, fmtCompact(val)));
    }

    /* --- البيانات --- */
    const hasData = buckets.some(function (b) { return b.total > 0; });

    if (!hasData) {
      svg.appendChild(svgEl('text', {
        x: padL + plotW / 2, y: padT + plotH / 2,
        'text-anchor': 'middle', class: 'empty-text'
      }, 'لا توجد بيانات ضمن الفلترة الحالية'));
    } else if (state.chartMode === 'bars') {
      buckets.forEach(function (b, i) {
        const barW = Math.min(40, slot * 0.5);
        const x = padL + i * slot + (slot - barW) / 2;
        let cursorY = padT + plotH;

        [
          { v: b.input, fill: 'url(#gInput)' },
          { v: b.output, fill: 'url(#gOutput)' },
          { v: b.cache, fill: 'url(#gCache)' }
        ].forEach(function (s) {
          if (s.v <= 0) return;
          const h = (s.v / maxVal) * plotH;
          cursorY -= h;
          svg.appendChild(svgEl('rect', {
            x: x, y: cursorY, width: barW, height: Math.max(h, 0.8), rx: 2, fill: s.fill
          }));
        });
      });
    } else {
      const pts = buckets.map(function (b, i) {
        return { x: padL + i * slot + slot / 2, y: y(b.total) };
      });
      const line = smoothPath(pts);
      const baseY = padT + plotH;
      const area = line +
        ' L ' + pts[pts.length - 1].x + ' ' + baseY +
        ' L ' + pts[0].x + ' ' + baseY + ' Z';

      svg.appendChild(svgEl('path', { d: area, fill: 'url(#gArea)' }));
      svg.appendChild(svgEl('path', {
        d: line, fill: 'none', stroke: '#8b7cff', 'stroke-width': '2.5', 'stroke-linecap': 'round'
      }));

      pts.forEach(function (p) {
        svg.appendChild(svgEl('circle', {
          cx: p.x, cy: p.y, r: 4.5, fill: '#12141d', stroke: '#8b7cff', 'stroke-width': '2.5'
        }));
      });
    }

    /* --- تسميات المحور الأفقي --- */
    buckets.forEach(function (b, i) {
      svg.appendChild(svgEl('text', {
        x: padL + i * slot + slot / 2, y: H - 20,
        'text-anchor': 'middle', class: 'axis-text'
      }, dfDay.format(b.date)));
    });

    /* --- مناطق التمرير (Hover) --- */
    buckets.forEach(function (b, i) {
      const zone = svgEl('rect', {
        x: padL + i * slot, y: padT, width: slot, height: plotH,
        class: 'hover-zone', 'data-index': String(i), tabindex: '0',
        'aria-label': dfDay.format(b.date) + ': ' + fmtInt(b.total) + ' توكن في ' + fmtInt(b.requests) + ' طلب'
      });
      // pointerenter يعمل بالماوس واللمس، وfocus يجعل الرسم قابلاً للاستخدام بلوحة المفاتيح
      zone.addEventListener('pointerenter', function () { showTip(i, b, y, slot, padL, W); });
      zone.addEventListener('focus', function () { showTip(i, b, y, slot, padL, W); });
      zone.addEventListener('blur', hideTip);
      svg.appendChild(zone);
    });
  }

  function showTip(i, bucket, y, slot, padL, W) {
    const tip = el.chartTip;
    const svg = el.chart;
    const wrap = el.chartWrap;

    tip.innerHTML =
      '<div class="tip-date">' + escapeHtml(dfDay.format(bucket.date)) + '</div>' +
      '<div class="tip-row"><span><i class="dot dot-input"></i>Input</span><b>' + fmtInt(bucket.input) + '</b></div>' +
      '<div class="tip-row"><span><i class="dot dot-output"></i>Output</span><b>' + fmtInt(bucket.output) + '</b></div>' +
      '<div class="tip-row"><span><i class="dot dot-cache"></i>Cache</span><b>' + fmtInt(bucket.cache) + '</b></div>' +
      '<div class="tip-row" style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.12)"><span>الإجمالي</span><b>' + fmtInt(bucket.total) + '</b></div>' +
      '<div class="tip-row"><span>الطلبات</span><b>' + fmtInt(bucket.requests) + '</b></div>';

    tip.hidden = false;

    const svgRect = svg.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const scale = svgRect.width / W;

    const cx = svgRect.left - wrapRect.left + (padL + i * slot + slot / 2) * scale;
    const cy = svgRect.top - wrapRect.top + y(bucket.total) * scale - tip.offsetHeight - 12;

    // إبقاء التلميح داخل حدود الحاوية حتى لا يسبب تمريراً أفقياً على الشاشات الصغيرة
    const half = tip.offsetWidth / 2;
    const clampedX = Math.min(Math.max(cx, half), Math.max(half, wrapRect.width - half));

    tip.style.left = clampedX + 'px';
    tip.style.top = Math.max(4, cy) + 'px';
  }

  function hideTip() { el.chartTip.hidden = true; }

  /* ================= الجدول ================= */
  function sortRecords(list) {
    const k = state.sortKey;
    const dir = state.sortDir === 'asc' ? 1 : -1;
    return list.slice().sort(function (a, b) {
      let av = a[k], bv = b[k];
      if (k === 'timestamp') { av = new Date(av).getTime(); bv = new Date(bv).getTime(); }
      if (typeof av === 'string') return av.localeCompare(String(bv), 'ar') * dir;
      if (av === bv) return 0;
      return (av < bv ? -1 : 1) * dir;
    });
  }

  function statusLabel(s) {
    return s === 'ok' ? 'ناجح' : (s === 'rate_limited' ? 'تجاوز الحد' : 'فاشل');
  }

  function renderTable() {
    const sorted = sortRecords(state.filtered);
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;

    const start = (state.page - 1) * PAGE_SIZE;
    const rows = sorted.slice(start, start + PAGE_SIZE);

    if (rows.length === 0) {
      el.tableBody.innerHTML =
        '<tr class="empty-row"><td colspan="8">لا توجد سجلات مطابقة. جرّب توسيع نطاق التاريخ أو إعادة تعيين الفلاتر.</td></tr>';
    } else {
      el.tableBody.innerHTML = rows.map(function (r) {
        const m = MODEL_BY_ID[r.model];
        const color = m ? m.color : '#8b7cff';
        return '<tr data-id="' + escapeHtml(r.id) + '" tabindex="0">' +
          '<td class="cell-muted">' + escapeHtml(dfShort.format(new Date(r.timestamp))) + '</td>' +
          '<td><span class="model-cell"><i style="background:' + color + '"></i>' + escapeHtml(r.modelName) + '</span></td>' +
          '<td class="cell-num">' + fmtInt(r.inputTokens) + '</td>' +
          '<td class="cell-num">' + fmtInt(r.outputTokens) + '</td>' +
          '<td class="cell-num hide-sm">' + fmtPct(r.cacheHitRate) + '</td>' +
          '<td class="cell-num hide-sm">' + fmtCost(r.cost) + '</td>' +
          '<td class="hide-sm"><span class="status status--' + escapeHtml(r.status) + '">' + statusLabel(r.status) + '</span></td>' +
          '<td><button class="row-btn" type="button" data-open="' + escapeHtml(r.id) + '">تفاصيل</button></td>' +
          '</tr>';
      }).join('');
    }

    el.tableSub.textContent = sorted.length > 0
      ? 'عرض ' + (start + 1) + '–' + (start + rows.length) + ' من ' + fmtInt(sorted.length) + ' عملية'
      : 'لا توجد عمليات';

    renderPager(totalPages, sorted.length);
  }

  function renderPager(totalPages, totalRows) {
    if (totalRows === 0) {
      el.pager.innerHTML = '<span class="pager-info">لا توجد نتائج</span>';
      return;
    }

    let html = '<span class="pager-info">صفحة ' + state.page + ' من ' + totalPages + '</span><div class="pager-btns">';
    html += '<button class="page-btn" type="button" data-page="prev"' + (state.page === 1 ? ' disabled' : '') + '>السابق</button>';

    for (let p = 1; p <= totalPages; p++) {
      if (totalPages > 7 && p > 2 && p < totalPages - 1 && Math.abs(p - state.page) > 1) {
        if (p === 3) html += '<span class="pager-info">…</span>';
        continue;
      }
      html += '<button class="page-btn' + (p === state.page ? ' is-current' : '') + '" type="button" data-page="' + p + '">' + p + '</button>';
    }

    html += '<button class="page-btn" type="button" data-page="next"' + (state.page === totalPages ? ' disabled' : '') + '>التالي</button>';
    html += '</div>';
    el.pager.innerHTML = html;
  }

  /* ================= النافذة المنبثقة ================= */
  function openModal(opts) {
    el.modalTitle.textContent = opts.title;
    el.modalSub.textContent = opts.sub || '';
    el.modalBody.innerHTML = opts.html;

    if (opts.copyText) {
      el.modalCopy.hidden = false;
      el.modalCopy.dataset.copy = opts.copyText;
    } else {
      el.modalCopy.hidden = true;
      el.modalCopy.dataset.copy = '';
    }

    lastFocused = document.activeElement;
    el.modalRoot.hidden = false;
    document.body.classList.add('no-scroll');
    el.modalBody.scrollTop = 0;
    el.modalClose.focus();
    // عزل التطبيق عن قارئات الشاشة ولوحة المفاتيح أثناء فتح النافذة
    el.app.setAttribute('aria-hidden', 'true');
    el.app.inert = true;
  }

  function closeModal() {
    if (el.modalRoot.hidden) return;
    el.modalRoot.hidden = true;
    document.body.classList.remove('no-scroll');
    el.app.removeAttribute('aria-hidden');
    el.app.inert = false;
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    lastFocused = null;
  }

  /** حصر التركيز داخل النافذة المنبثقة (Tab / Shift+Tab) */
  function trapFocus(ev) {
    const selector = 'button:not([hidden]):not([disabled]), [href], input:not([disabled]), ' +
      'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const nodes = Array.prototype.slice.call(el.modalRoot.querySelectorAll(selector))
      .filter(function (n) { return n.offsetParent !== null || n === document.activeElement; });
    if (!nodes.length) return;

    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;

    if (!el.modalRoot.contains(active)) { ev.preventDefault(); first.focus(); return; }
    if (ev.shiftKey && active === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && active === last) { ev.preventDefault(); first.focus(); }
  }

  /** صف تفاصيل داخل النافذة. mono=true لجعل القيمة بخط أحادي المسافة */
  function detailRow(k, v, cls, mono) {
    return '<div class="detail' + (cls ? ' ' + cls : '') + '">' +
      '<span class="k">' + escapeHtml(k) + '</span>' +
      '<span class="v' + (mono ? ' mono' : '') + '">' + v + '</span>' +
      '</div>';
  }

  function openRecordModal(id) {
    const r = RECORD_BY_ID[id];
    if (!r) return;

    const m = MODEL_BY_ID[r.model] || { color: '#8b7cff', vendor: '—' };
    const safeTotal = r.totalTokens || 1;
    const pct = function (v) { return (v / safeTotal * 100).toFixed(2) + '%'; };

    const html =
      '<div class="detail-grid">' +
        detailRow('معرّف الطلب', escapeHtml(r.id), 'detail--full', true) +
        detailRow('التاريخ والوقت', escapeHtml(dfFull.format(new Date(r.timestamp)))) +
        detailRow('الحالة', '<span class="status status--' + escapeHtml(r.status) + '">' + statusLabel(r.status) + '</span>') +
        detailRow('النموذج', '<span class="model-cell"><i style="background:' + m.color + '"></i>' + escapeHtml(r.modelName) + '</span>') +
        detailRow('نقطة النهاية', escapeHtml(r.endpoint)) +
        detailRow('مساحة العمل', escapeHtml(r.workspace)) +
        detailRow('زمن الاستجابة', fmtDuration(r.latencyMs)) +
        detailRow('Input Tokens', fmtInt(r.inputTokens)) +
        detailRow('Output Tokens', fmtInt(r.outputTokens)) +
        detailRow('Cache Read Tokens', fmtInt(r.cacheReadTokens)) +
        detailRow('إجمالي التوكنز', '<strong>' + fmtInt(r.totalTokens) + '</strong>') +
        detailRow('التكلفة التقديرية', fmtCost(r.cost)) +
        detailRow('Cache Hit Rate',
          fmtPct(r.cacheHitRate) +
          '<span class="meter" style="display:block"><i style="width:' + Math.round(r.cacheHitRate * 100) + '%;background:linear-gradient(90deg,#34d399,#22d3ee)"></i></span>',
          'detail--full') +
        detailRow('توزيع التوكنز (Input / Output / Cache)',
          '<span class="stack-bar">' +
            '<i style="width:' + pct(r.inputTokens) + ';background:#8b7cff"></i>' +
            '<i style="width:' + pct(r.outputTokens) + ';background:#22d3ee"></i>' +
            '<i style="width:' + pct(r.cacheReadTokens) + ';background:#34d399"></i>' +
          '</span>', 'detail--full') +
      '</div>' +
      (r.note ? '<div class="filter-note" style="margin:0">' + escapeHtml(r.note) + '</div>' : '');

    openModal({
      title: 'تفاصيل العملية',
      sub: r.id,
      html: html,
      copyText: r.id
    });
  }

  /* ================= التشخيص / الاختبارات ================= */
  function runDiagnostics() {
    const results = [];

    function assert(cond, msg) { if (!cond) throw new Error(msg || 'فشل الشرط'); }
    function t(name, fn) {
      try { fn(); results.push({ name: name, pass: true, msg: '' }); }
      catch (e) { results.push({ name: name, pass: false, msg: e.message }); }
    }

    const savedFilters = JSON.parse(JSON.stringify(state.filters));

    t('مجلد البيانات يحتوي على سجلات', function () {
      assert(RECORDS.length > 0, 'لا توجد سجلات');
    });

    t('معرّفات الطلبات غير مكررة', function () {
      const seen = new Set();
      RECORDS.forEach(function (r) {
        assert(!seen.has(r.id), 'معرّف مكرر: ' + r.id);
        seen.add(r.id);
      });
    });

    t('إجمالي التوكنز = Input + Output + Cache', function () {
      RECORDS.forEach(function (r) {
        assert(r.totalTokens === r.inputTokens + r.outputTokens + r.cacheReadTokens, 'اختلاف في ' + r.id);
      });
    });

    t('Cache Hit Rate محسوب بشكل صحيح', function () {
      RECORDS.forEach(function (r) {
        const base = r.inputTokens + r.cacheReadTokens;
        const expected = base > 0 ? r.cacheReadTokens / base : 0;
        assert(Math.abs(r.cacheHitRate - expected) < 1e-9, 'قيمة خاطئة في ' + r.id);
      });
    });

    t('التكلفة موجبة لكل عملية ناجحة', function () {
      RECORDS.filter(function (r) { return r.status === 'ok'; }).forEach(function (r) {
        assert(r.cost > 0, 'تكلفة غير موجبة في ' + r.id);
      });
    });

    t('التكلفة محسوبة وفق أسعار النموذج لكل مليون توكن', function () {
      RECORDS.forEach(function (r) {
        const m = MODEL_BY_ID[r.model];
        assert(!!m, 'نموذج مجهول: ' + r.model);
        const expected = (r.inputTokens * m.inputPrice +
                          r.outputTokens * m.outputPrice +
                          r.cacheReadTokens * m.cachePrice) / 1e6;
        assert(Math.abs(expected - r.cost) < 1e-9, 'تكلفة خاطئة في ' + r.id);
      });
    });

    t('السجلات مرتبة تنازلياً حسب الوقت', function () {
      for (let i = 1; i < RECORDS.length; i++) {
        assert(new Date(RECORDS[i - 1].timestamp) >= new Date(RECORDS[i].timestamp), 'ترتيب خاطئ عند ' + i);
      }
    });

    t('كل نموذج مستخدم موجود في قائمة النماذج', function () {
      RECORDS.forEach(function (r) { assert(!!MODEL_BY_ID[r.model], 'نموذج مجهول: ' + r.model); });
    });

    t('مجموع دلاء الأيام السبعة = مجموع كل السجلات', function () {
      state.filters = { model: 'all', from: '', to: '', q: '' };
      state.filtered = applyFilters();
      const buckets = buildBuckets();
      const sumBuckets = buckets.reduce(function (a, b) { return a + b.total; }, 0);
      const sumAll = RECORDS.reduce(function (a, r) { return a + r.totalTokens; }, 0);
      assert(sumBuckets === sumAll, 'مجموع الدلاء ' + sumBuckets + ' ≠ ' + sumAll);
    });

    t('فلترة النموذج تُرجع سجلات النموذج فقط', function () {
      const id = MODELS[0].id;
      state.filters = { model: id, from: '', to: '', q: '' };
      const res = applyFilters();
      assert(res.length > 0, 'لا نتائج للنموذج ' + id);
      assert(res.every(function (r) { return r.model === id; }), 'ظهر نموذج آخر');
    });

    t('فلترة التاريخ تستبعد ما قبل النطاق', function () {
      const today = dayKey(new Date());
      state.filters = { model: 'all', from: today, to: today, q: '' };
      const res = applyFilters();
      assert(res.length > 0, 'لا نتائج لليوم الحالي');
      assert(res.every(function (r) { return r.dayKey === today; }), 'ظهرت سجلات من يوم آخر');
    });

    t('نطاق تاريخ معكوس يُرجع صفر نتائج', function () {
      state.filters = { model: 'all', from: '2099-01-01', to: '2020-01-01', q: '' };
      assert(applyFilters().length === 0, 'كان يجب أن تكون النتائج فارغة');
    });

    t('البحث النصي يطابق معرّف الطلب', function () {
      const target = RECORDS[0];
      state.filters = { model: 'all', from: '', to: '', q: target.id };
      const res = applyFilters();
      assert(res.length === 1 && res[0].id === target.id, 'البحث لم يجد السجل المطلوب');
    });

    t('niceMax أكبر من أو تساوي القيمة', function () {
      [1, 9, 123, 4500, 78000, 999999].forEach(function (v) {
        assert(niceMax(v) >= v, 'niceMax(' + v + ') = ' + niceMax(v));
      });
    });

    t('تنسيق الأرقام والتواريخ يعمل', function () {
      assert(fmtInt(1234567) === '1,234,567', 'fmtInt: ' + fmtInt(1234567));
      assert(fmtCompact(1500) === '1.5k', 'fmtCompact: ' + fmtCompact(1500));
      assert(fmtPct(0.5) === '50.0%', 'fmtPct: ' + fmtPct(0.5));
      assert(dfDay.format(new Date()).length > 0, 'تنسيق التاريخ فارغ');
    });

    t('عناصر الواجهة المطلوبة موجودة', function () {
      ['chart', 'tableBody', 'modalRoot', 'sidebar', 'kpiTotal', 'fModel', 'fFrom', 'fTo', 'fQuery']
        .forEach(function (id) { assert(!!document.getElementById(id), 'عنصر مفقود: ' + id); });
    });

    // استرجاع الحالة الأصلية
    state.filters = savedFilters;
    state.filtered = applyFilters();

    const passed = results.filter(function (r) { return r.pass; }).length;
    const failed = results.length - passed;

    const html = '<ul class="diag-list">' + results.map(function (r) {
      return '<li class="diag-item ' + (r.pass ? 'pass' : 'fail') + '">' +
        '<span class="mark">' + (r.pass ? '✓' : '✕') + '</span>' +
        '<span>' + escapeHtml(r.name) + (r.msg ? '<span class="why">' + escapeHtml(r.msg) + '</span>' : '') + '</span>' +
        '</li>';
    }).join('') + '</ul>';

    openModal({
      title: 'نتائج الاختبارات التلقائية',
      sub: passed + ' ناجح من ' + results.length + (failed ? ' — ' + failed + ' فاشل' : ' — لا توجد أخطاء'),
      html: html
    });
  }

  /* ================= الواجهة ================= */
  function updateFilterNote() {
    const f = state.filters;
    const invalid = !!(f.from && f.to && new Date(f.from) > new Date(f.to));
    el.filterNote.hidden = !invalid;
    if (invalid) {
      el.filterNote.textContent = 'نطاق التاريخ غير صحيح: تاريخ "من" بعد تاريخ "إلى". لن تظهر أي نتائج.';
    }
  }

  function render() {
    state.filtered = applyFilters();
    updateFilterNote();
    renderKPIs();
    renderChart();
    renderTable();
  }

  function populateModelSelect() {
    const counts = Object.create(null);
    RECORDS.forEach(function (r) { counts[r.model] = (counts[r.model] || 0) + 1; });

    el.fModel.innerHTML = '<option value="all">كل النماذج (' + RECORDS.length + ')</option>' +
      MODELS.map(function (m) {
        return '<option value="' + escapeHtml(m.id) + '">' + escapeHtml(m.name) +
          ' (' + (counts[m.id] || 0) + ')</option>';
      }).join('');
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(el.toast._t);
    el.toast._t = setTimeout(function () { el.toast.hidden = true; }, 2200);
  }

  function onFilterChange() {
    state.filters.model = el.fModel.value;
    state.filters.from = el.fFrom.value;
    state.filters.to = el.fTo.value;
    state.filters.q = el.fQuery.value;
    state.page = 1;
    render();
  }

  function resetFilters() {
    el.fModel.value = 'all';
    el.fFrom.value = '';
    el.fTo.value = '';
    el.fQuery.value = '';
    onFilterChange();
    toast('تم إعادة تعيين الفلاتر');
  }

  function isMobile() { return window.innerWidth <= 900; }

  /** مزامنة حالة القائمة الجانبية مع حجم الشاشة (aria-expanded / الخلفية / inert) */
  function syncSidebarState() {
    if (isMobile()) {
      const open = el.sidebar.classList.contains('open');
      el.backdrop.hidden = !open;
      el.sidebar.inert = !open;
      el.sidebarToggle.setAttribute('aria-expanded', String(open));
      el.sidebarToggle.setAttribute('aria-label', open ? 'إغلاق القائمة الجانبية' : 'فتح القائمة الجانبية');
    } else {
      el.sidebar.classList.remove('open');
      el.backdrop.hidden = true;
      el.sidebar.inert = false;
      const collapsed = el.app.classList.contains('collapsed');
      el.sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
      el.sidebarToggle.setAttribute('aria-label', collapsed ? 'فتح القائمة الجانبية' : 'طيّ القائمة الجانبية');
    }
  }

  function toggleSidebar() {
    if (isMobile()) {
      el.sidebar.classList.toggle('open');
    } else {
      const collapsed = el.app.classList.toggle('collapsed');
      try { localStorage.setItem('aiud:collapsed', collapsed ? '1' : '0'); } catch (e) { /* تجاهل */ }
      setTimeout(hideTip, 240);
    }
    syncSidebarState();
  }

  function closeMobileSidebar() {
    el.sidebar.classList.remove('open');
    syncSidebarState();
  }

  /* ================= التهيئة ================= */
  function init() {
    [
      'app', 'sidebar', 'backdrop', 'sidebarToggle', 'btnTests', 'topbarSub',
      'chart', 'chartWrap', 'chartTip', 'tableBody', 'tableSub', 'pager',
      'fModel', 'fFrom', 'fTo', 'fQuery', 'fReset', 'filterNote',
      'kpiTotal', 'kpiTotalSub', 'kpiInput', 'kpiInputSub', 'kpiOutput', 'kpiOutputSub',
      'kpiCache', 'kpiCacheSub', 'kpiCost', 'kpiCostSub', 'kpiRequests', 'kpiRequestsSub',
      'kpiLatency', 'kpiLatencySub', 'kpiError', 'kpiErrorSub',
      'modalRoot', 'modalTitle', 'modalSub', 'modalBody', 'modalClose', 'modalOk', 'modalCopy',
      'toast', 'generatedAt'
    ].forEach(function (id) { el[id] = document.getElementById(id); });

    // استرجاع حالة الطي (سطح المكتب)
    try {
      if (localStorage.getItem('aiud:collapsed') === '1' && window.innerWidth > 900) {
        el.app.classList.add('collapsed');
        el.sidebarToggle.setAttribute('aria-expanded', 'false');
      }
    } catch (e) { /* تجاهل */ }

    populateModelSelect();

    // النطاق الافتراضي: آخر 7 أيام
    const days = lastSevenDays();
    el.fFrom.value = dayKey(days[0]);
    el.fTo.value = dayKey(days[days.length - 1]);
    state.filters.from = el.fFrom.value;
    state.filters.to = el.fTo.value;

    el.generatedAt.textContent = 'تاريخ توليد البيانات: ' + dfFull.format(new Date(DATA.generatedAt));

    /* --- مستمعو الأحداث --- */
    el.fModel.addEventListener('change', onFilterChange);
    el.fFrom.addEventListener('change', onFilterChange);
    el.fTo.addEventListener('change', onFilterChange);
    el.fQuery.addEventListener('input', onFilterChange);
    el.fReset.addEventListener('click', resetFilters);

    el.sidebarToggle.addEventListener('click', toggleSidebar);
    el.backdrop.addEventListener('click', closeMobileSidebar);
    el.btnTests.addEventListener('click', runDiagnostics);

    // نوع الرسم
    document.querySelectorAll('.seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.chartMode = btn.dataset.mode;
        document.querySelectorAll('.seg-btn').forEach(function (b) {
          const active = b.dataset.mode === state.chartMode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        hideTip();
        renderChart();
      });
    });

    // التنقل في القائمة الجانبية
    document.querySelectorAll('.nav-item').forEach(function (link) {
      link.addEventListener('click', function (ev) {
        ev.preventDefault();
        document.querySelectorAll('.nav-item').forEach(function (l) {
          l.classList.remove('is-active');
          l.removeAttribute('aria-current');
        });
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'true');
        const target = document.getElementById(link.dataset.target);
        if (target) target.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'start' });
        if (isMobile()) closeMobileSidebar();
      });
    });

    // إخفاء التلميح عند مغادرة الرسم أو التمرير
    el.chartWrap.addEventListener('mouseleave', hideTip);
    window.addEventListener('scroll', hideTip, { passive: true });
    window.addEventListener('resize', hideTip);

    // فرز الجدول
    function updateSortIndicators() {
      document.querySelectorAll('.th-btn').forEach(function (btn) {
        const th = btn.closest('th');
        if (!th) return;
        if (btn.dataset.sort === state.sortKey) {
          th.setAttribute('aria-sort', state.sortDir === 'asc' ? 'ascending' : 'descending');
        } else {
          th.removeAttribute('aria-sort');
        }
      });
    }

    document.querySelectorAll('.th-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.dataset.sort;
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortKey = key;
          state.sortDir = (key === 'modelName') ? 'asc' : 'desc';
        }
        state.page = 1;
        updateSortIndicators();
        renderTable();
      });
    });
    updateSortIndicators();

    // النقر على صفوف الجدول / زر التفاصيل
    el.tableBody.addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-open]');
      if (btn) { openRecordModal(btn.dataset.open); return; }
      const row = ev.target.closest('tr[data-id]');
      if (row) openRecordModal(row.dataset.id);
    });

    el.tableBody.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      if (ev.target.closest('[data-open]')) return; // زر التفاصيل يتعامل معه المتصفح
      const row = ev.target.closest('tr[data-id]');
      if (row) { ev.preventDefault(); openRecordModal(row.dataset.id); }
    });

    // الترقيم
    el.pager.addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-page]');
      if (!btn || btn.disabled) return;
      const val = btn.dataset.page;
      const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
      if (val === 'prev') state.page = Math.max(1, state.page - 1);
      else if (val === 'next') state.page = Math.min(totalPages, state.page + 1);
      else state.page = Number(val);
      renderTable();
    });

    // النافذة المنبثقة
    el.modalClose.addEventListener('click', closeModal);
    el.modalOk.addEventListener('click', closeModal);
    el.modalRoot.addEventListener('click', function (ev) {
      if (ev.target.hasAttribute('data-close')) closeModal();
    });

    el.modalCopy.addEventListener('click', function () {
      const text = el.modalCopy.dataset.copy || '';
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(function () { toast('تم نسخ المعرّف'); })
          .catch(function () { toast('تعذّر النسخ: ' + text); });
      } else {
        toast('تعذّر النسخ: ' + text);
      }
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (!el.modalRoot.hidden) closeModal();
        else if (isMobile()) closeMobileSidebar();
        return;
      }
      if (ev.key === 'Tab' && !el.modalRoot.hidden) trapFocus(ev);
    });

    // إغلاق الدرج عند العودة لوضع سطح المكتب + إعادة مزامنة حالة القائمة
    window.addEventListener('resize', function () {
      if (!isMobile()) el.sidebar.classList.remove('open');
      syncSidebarState();
    });

    // أول رسم
    syncSidebarState();
    render();

    // واجهة برمجية للتشخيص اليدوي من الـ console
    window.AUD = {
      state: state,
      render: render,
      applyFilters: applyFilters,
      buildBuckets: buildBuckets,
      runDiagnostics: runDiagnostics,
      openRecordModal: openRecordModal,
      data: DATA
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

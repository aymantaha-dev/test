/* ============================================================
   assets/data.js — مجموعة بيانات تجريبية (DEMO DATA)
   ------------------------------------------------------------
   ⚠️  كل الأرقام هنا مولّدة محلياً بواسطة مولّد أرقام عشوائية
   ببذرة ثابتة (seeded PRNG). لا تتصل بأي API ولا تمثّل أي
   استهلاك حقيقي لأي مزوّد. الغرض الوحيد هو عرض الواجهة.
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------- 1) مولّد أرقام عشوائية ببذرة ثابتة (mulberry32) ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rand = mulberry32(20261220);
  const rnd = (min, max) => min + rand() * (max - min);
  const rndInt = (min, max) => Math.floor(rnd(min, max + 1));
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  /* ---------- 2) كتالوج النماذج (أسماء وأسعار وهمية للعرض) ---------- */
  const MODELS = [
    { id: 'nova-pro-3',     name: 'Nova Pro 3',      vendor: 'Nova Labs', inputPrice: 3.00,  outputPrice: 15.00, cachePrice: 0.300, color: '#8b7cff' },
    { id: 'nova-mini',      name: 'Nova Mini',      vendor: 'Nova Labs', inputPrice: 0.25,  outputPrice: 1.25,  cachePrice: 0.025, color: '#7dd3fc' },
    { id: 'atlas-sonnet-4', name: 'Atlas Sonnet 4', vendor: 'Atlas AI',  inputPrice: 3.00,  outputPrice: 15.00, cachePrice: 0.300, color: '#34d399' },
    { id: 'helios-2-pro',   name: 'Helios 2 Pro',   vendor: 'Helios',    inputPrice: 1.25,  outputPrice: 10.00, cachePrice: 0.125, color: '#fbbf24' },
    { id: 'llama-3.3-70b',  name: 'Llama 3.3 70B',  vendor: 'Meta',      inputPrice: 0.60,  outputPrice: 0.70,  cachePrice: 0.060, color: '#f472b6' },
    { id: 'qwen-max',       name: 'Qwen Max',       vendor: 'Qwen',      inputPrice: 1.60,  outputPrice: 6.40,  cachePrice: 0.160, color: '#fb7185' }
  ];

  const ENDPOINTS = ['/v1/chat/completions', '/v1/chat/completions', '/v1/responses', '/v1/responses', '/v1/embeddings'];
  const WORKSPACES = ['منصة الدعم', 'تطبيق الجوال', 'المساعد الداخلي', 'تحليل البيانات', 'بوابة المطورين'];

  /* ---------- 3) أدوات التاريخ ---------- */
  function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function dayKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + da;
  }
  function hexId(used) {
    let id;
    do {
      let s = '';
      for (let i = 0; i < 10; i++) s += '0123456789abcdef'[rndInt(0, 15)];
      id = 'req_' + s;
    } while (used.has(id));
    used.add(id);
    return id;
  }

  /* ---------- 4) التوليد ---------- */
  const DAYS_BACK = 6;           // آخر 7 أيام (اليوم + 6)
  const now = new Date();
  const today = startOfDay(now);
  const usedIds = new Set();
  const records = [];

  for (let back = DAYS_BACK; back >= 0; back--) {
    const day = new Date(today);
    day.setDate(day.getDate() - back);

    const dow = day.getDay();                 // 0 = الأحد ... 5 = الجمعة, 6 = السبت
    const isWeekend = (dow === 5 || dow === 6);
    const count = isWeekend ? rndInt(10, 16) : rndInt(19, 28);
    const maxHour = back === 0 ? Math.max(0, now.getHours()) : 23;

    for (let i = 0; i < count; i++) {
      const model = pick(MODELS);
      const endpoint = pick(ENDPOINTS);
      const isEmbedding = endpoint === '/v1/embeddings';

      const ts = new Date(day);
      ts.setHours(rndInt(0, maxHour), rndInt(0, 59), rndInt(0, 59), 0);
      if (ts > now) ts.setTime(now.getTime() - rndInt(60, 900) * 1000);

      // الحالة (معظمها ناجح)
      const roll = rand();
      const status = roll < 0.93 ? 'ok' : (roll < 0.972 ? 'rate_limited' : 'error');

      // التوكنز
      const inputTokens = rndInt(400, 9000);
      const cacheReadTokens = rand() < 0.72 ? Math.round(inputTokens * rnd(0.15, 0.75)) : 0;
      const outputTokens = (isEmbedding || status === 'error') ? 0 : rndInt(120, 2200);
      const totalTokens = inputTokens + outputTokens + cacheReadTokens;

      const cacheBase = inputTokens + cacheReadTokens;
      const cacheHitRate = cacheBase > 0 ? cacheReadTokens / cacheBase : 0;

      // التكلفة بالدولار (سعر لكل مليون توكن)
      const cost = (inputTokens * model.inputPrice +
                    outputTokens * model.outputPrice +
                    cacheReadTokens * model.cachePrice) / 1e6;

      const latencyMs = status === 'error' ? rndInt(120, 700)
                        : (isEmbedding ? rndInt(120, 900) : rndInt(420, 5200));

      let note = '';
      if (status === 'rate_limited') note = 'تم تجاوز حد الطلبات المسموح (429)';
      if (status === 'error') note = pick(['انتهت مهلة الطلب (timeout)', 'خدمة النموذج غير متاحة مؤقتاً (503)', 'طلب غير صالح (400)']);

      records.push({
        id: hexId(usedIds),
        timestamp: ts.toISOString(),
        dayKey: dayKey(ts),
        model: model.id,
        modelName: model.name,
        endpoint: endpoint,
        workspace: pick(WORKSPACES),
        inputTokens: inputTokens,
        outputTokens: outputTokens,
        cacheReadTokens: cacheReadTokens,
        totalTokens: totalTokens,
        cacheHitRate: cacheHitRate,
        cost: cost,
        latencyMs: latencyMs,
        status: status,
        note: note
      });
    }
  }

  // ترتيب تنازلي حسب الوقت (الأحدث أولاً)
  records.sort(function (a, b) {
    return new Date(b.timestamp) - new Date(a.timestamp);
  });

  global.AIUsageData = {
    demo: true,
    generatedAt: now.toISOString(),
    note: 'بيانات تجريبية مولّدة محلياً — ليست استهلاكاً حقيقياً',
    MODELS: MODELS,
    records: records
  };

})(window);

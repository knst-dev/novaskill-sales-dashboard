(() => {
  'use strict';

  const PERIODS = {
    june: {
      key: 'june',
      label: 'Июнь',
      fullLabel: 'Июнь 2026',
      warm: 92,
      hot: 9,
      warmBadge: null,
      warmNote: 'Базовый месяц наблюдения',
      hotBadge: null,
      hotNote: 'Базовый месяц наблюдения',
    },
    july: {
      key: 'july',
      label: 'Июль',
      fullLabel: 'Июль 2026',
      warm: 127,
      hot: 14,
      warmBadge: '▲ +38% к июню',
      warmNote: '(+35/день)',
      hotBadge: '▲ +56% к июню',
      hotNote: '(+5/день)',
    },
    august: {
      key: 'august',
      label: 'Август',
      fullLabel: 'Август 2026',
      warm: 176,
      hot: 18,
      warmBadge: '▲ +91% к июню',
      warmNote: '(+84/день)',
      hotBadge: '▲ +100% к июню',
      hotNote: '(+9/день)',
    },
  };

  const LAUNCH = {
    avgWarm: 420,
    peakWarm: 690,
    peakHot: 86,
  };

  const FUNNELS = {
    warm: {
      key: 'warm',
      title: 'Воронка: теплые контакты',
      otherKey: 'hot',
      otherLabel: 'горячих заявок',
      barColor: '#18181b',
      stages: [
        { name: 'Входящие контакты', per100: 100, step: 'Исходный поток' },
        { name: 'Начали диалог', per100: 64, step: '64% от входящих (36% не вышли на диалог)' },
        { name: 'Оформили заказ или внесли деньги', per100: 18, step: '28% от начавших диалог' },
        { name: 'Полностью оплатили за 14 дней', per100: 7, step: '39% от оформивших заказ' },
      ],
      insight:
        'Из 100 теплых контактов до полной оплаты доходят 7. На первом шаге теряются 36% обращений, при том что на 65% входящих сначала отвечает только автоматика.',
    },
    hot: {
      key: 'hot',
      title: 'Воронка: горячие заявки',
      otherKey: 'warm',
      otherLabel: 'теплых контактов',
      barColor: '#0f4c81',
      stages: [
        { name: 'Входящие заявки', per100: 100, step: 'Исходный поток' },
        { name: 'Начали диалог', per100: 82, step: '82% от входящих (18% не дошли до диалога)' },
        { name: 'Оформили заказ или внесли деньги', per100: 61, step: '74% от начавших диалог' },
        { name: 'Полностью оплатили за 14 дней', per100: 43, step: '70% от оформивших заказ' },
      ],
      insight:
        'Из 100 горячих заявок полностью оплачивают 43 (в 6,1 раза выше теплых). Даже в этом сегменте 18% не начинают диалог при медиане первого ответа 8 ч 40 мин.',
    },
  };

  const REQUIRED_HOURS = 48;
  const SHIFT_NORM = 7;
  const DAYS_PER_WEEK = 7;
  const RESERVE_RATE = 0.2;

  const state = {
    period: 'august',
    showLaunches: true,
    funnel: 'warm',
    managersInShift: 7,
    schedule: '5_2',
  };

  const fmt = (n, digits = 1) => n.toFixed(digits).replace('.', ',');

  function setTrend(el, badge, note) {
    if (badge) {
      el.innerHTML = `<span class="trend-up">${badge}</span> ${note}`;
    } else {
      el.textContent = note;
    }
  }

  function updatePeriodUI() {
    const p = PERIODS[state.period];
    const ratio = p.warm / p.hot;
    const hotShare = (p.hot / p.warm) * 100;

    document.getElementById('period-caption').textContent =
      `${p.fullLabel}: 1 горячая заявка на ${fmt(ratio, 1)} нового теплого контакта`;
    document.getElementById('kpi-warm').textContent = String(p.warm);
    setTrend(document.getElementById('kpi-warm-delta'), p.warmBadge, p.warmNote);
    document.getElementById('kpi-hot').textContent = String(p.hot);
    setTrend(document.getElementById('kpi-hot-delta'), p.hotBadge, p.hotNote);
    document.getElementById('kpi-ratio').textContent = fmt(ratio, 1);
    document.getElementById('kpi-ratio-delta').textContent = `доля горячих: ${fmt(hotShare, 1)}%`;

    document.querySelectorAll('[data-period-group] [data-period]').forEach((btn) => {
      const active = btn.dataset.period === state.period;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    renderFlowChart();
    renderFunnel();
  }

  function renderFlowChart() {
    const wrap = document.getElementById('flow-chart');
    const items = [
      { key: 'june', label: 'Июнь', warm: PERIODS.june.warm, hot: PERIODS.june.hot, isPeak: false, mult: null },
      { key: 'july', label: 'Июль', warm: PERIODS.july.warm, hot: PERIODS.july.hot, isPeak: false, mult: null },
      { key: 'august', label: 'Август', warm: PERIODS.august.warm, hot: PERIODS.august.hot, isPeak: false, mult: null },
    ];

    if (state.showLaunches) {
      items.push(
        { key: 'launch_avg', label: 'Запуск ср.', warm: LAUNCH.avgWarm, hot: null, isPeak: true, mult: '2,4x' },
        { key: 'launch_peak', label: 'Пик запуска', warm: LAUNCH.peakWarm, hot: LAUNCH.peakHot, isPeak: true, mult: '3,9x' }
      );
    }

    document.getElementById('legend-launch').style.display = state.showLaunches ? '' : 'none';

    const W = 560;
    const H = 264;
    const padL = 36;
    const padR = 12;
    const padT = 36;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = state.showLaunches ? 720 : 200;
    const ticks = state.showLaunches ? [0, 180, 360, 540, 720] : [0, 50, 100, 150, 200];

    const yOf = (v) => padT + plotH - (v / maxVal) * plotH;
    const groupW = plotW / items.length;
    const barW = Math.min(30, groupW * 0.32);

    const defs = `
      <defs>
        <pattern id="peak-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#f4f4f5"/>
          <line x1="0" y1="0" x2="0" y2="6" stroke="#71717a" stroke-width="2"/>
        </pattern>
      </defs>
    `;

    let grid = '';
    ticks.forEach((t) => {
      const y = yOf(t);
      const isBase = t === 0;
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${isBase ? '#d4d4d8' : '#e4e4e7'}" stroke-dasharray="${isBase ? '' : '2 3'}"/>`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="11.5" fill="#71717a">${t}</text>`;
    });

    // Reference baseline line for August (176) when launch peaks are shown
    let refLine = '';
    if (state.showLaunches) {
      const augY = yOf(PERIODS.august.warm);
      const startX = padL + groupW * 2;
      refLine += `<line x1="${startX}" y1="${augY}" x2="${W - padR}" y2="${augY}" stroke="#0f4c81" stroke-width="1" stroke-dasharray="4 3" opacity="0.8"/>`;
      refLine += `<rect x="${W - padR - 68}" y="${augY - 17}" width="68" height="14" rx="2" fill="#ffffff" fill-opacity="0.92"/>`;
      refLine += `<text x="${W - padR - 3}" y="${augY - 6}" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="10.5" font-weight="600" fill="#0f4c81">Август: 176</text>`;
    }

    let bars = '';
    items.forEach((it, idx) => {
      const cx = padL + groupW * idx + groupW / 2;
      const selected = it.key === state.period;
      const clickableAttr = !it.isPeak ? `class="chart-bar-group" data-chart-period="${it.key}"` : '';

      let groupContent = '';

      if (selected) {
        groupContent += `<rect x="${padL + groupW * idx + 4}" y="${padT - 12}" width="${groupW - 8}" height="${plotH + 16}" rx="3" fill="#f0f6fc" stroke="#c5dcf2" stroke-width="1"/>`;
      }

      const warmH = Math.max(3, (it.warm / maxVal) * plotH);
      const warmY = yOf(it.warm);
      const warmX = it.hot !== null ? cx - barW - 2 : cx - barW / 2;

      if (it.isPeak) {
        groupContent += `<rect x="${warmX}" y="${warmY}" width="${barW}" height="${warmH}" rx="2" fill="url(#peak-hatch)" stroke="#71717a" stroke-width="1"/>`;
      } else {
        const fill = selected ? '#09090b' : '#a1a1aa';
        groupContent += `<rect x="${warmX}" y="${warmY}" width="${barW}" height="${warmH}" rx="2" fill="${fill}"/>`;
      }

      const valueLabel = it.warm;
      groupContent += `<text x="${warmX + barW / 2}" y="${warmY - 6}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12" font-weight="${selected || it.isPeak ? '700' : '500'}" fill="${selected ? '#09090b' : '#3f3f46'}">${valueLabel}</text>`;

      if (it.mult) {
        groupContent += `<text x="${warmX + barW / 2}" y="${warmY - 21}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="10.5" font-weight="600" fill="#0f4c81">${it.mult}</text>`;
      }

      if (it.hot !== null) {
        const hotH = Math.max(3, (it.hot / maxVal) * plotH);
        const hotY = yOf(it.hot);
        const hotX = cx + 2;
        const hotFill = it.isPeak ? '#0f4c81' : selected ? '#0f4c81' : '#93c5fd';
        groupContent += `<rect x="${hotX}" y="${hotY}" width="${barW}" height="${hotH}" rx="2" fill="${hotFill}"/>`;
        groupContent += `<text x="${hotX + barW / 2}" y="${hotY - 6}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12" font-weight="${selected || it.isPeak ? '700' : '500'}" fill="${selected || it.isPeak ? '#0f4c81' : '#71717a'}">${it.hot}</text>`;
      }

      groupContent += `<text x="${cx}" y="${H - 9}" text-anchor="middle" font-size="12.5" font-weight="${selected ? '700' : '400'}" fill="${selected ? '#09090b' : '#71717a'}">${it.label}</text>`;

      bars += `<g ${clickableAttr}>${groupContent}</g>`;
    });

    wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${defs}${grid}${bars}${refLine}</svg>`;

    wrap.querySelectorAll('[data-chart-period]').forEach((el) => {
      el.addEventListener('click', () => {
        state.period = el.getAttribute('data-chart-period');
        updatePeriodUI();
      });
    });
  }

  function renderFunnel() {
    const f = FUNNELS[state.funnel];
    const other = FUNNELS[f.otherKey];
    const p = PERIODS[state.period];
    const dailyBase = state.funnel === 'warm' ? p.warm : p.hot;

    document.getElementById('funnel-heading').textContent = f.title;
    document.getElementById('funnel-sub').textContent =
      `Расчет на 100 обращений и проекция на дневной поток (${p.label}: ${dailyBase}/день).`;
    document.getElementById('funnel-marker-hint').textContent =
      `Вертикальная засечка: уровень ${f.otherLabel}`;
    document.getElementById('funnel-insight').textContent = f.insight;

    const container = document.getElementById('funnel-bars');
    container.innerHTML = f.stages
      .map((st, i) => {
        const dailyVal = Math.round((dailyBase * st.per100) / 100);
        const otherPct = other.stages[i].per100;
        const showGhost = i > 0;
        return `
          <div class="funnel-row">
            <div class="funnel-row-top">
              <span class="funnel-name">${st.name}</span>
              <span class="funnel-nums mono"><strong>${st.per100}%</strong><span>(~${dailyVal}/день)</span></span>
            </div>
            <div class="funnel-track">
              <div class="funnel-bar" style="width: ${st.per100}%; background: ${f.barColor};"></div>
              ${showGhost ? `<div class="funnel-ghost-marker" style="left: ${otherPct}%" title="Для сравнения (${f.otherLabel}): ${otherPct}%"></div>` : ''}
            </div>
            <div class="funnel-meta">
              <span>${st.step}</span>
              ${showGhost ? `<span class="mono">Сравнение: ${otherPct}%</span>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    document.querySelectorAll('#funnel-switcher [data-funnel]').forEach((btn) => {
      const active = btn.dataset.funnel === state.funnel;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const activeClass = state.funnel === 'hot' ? 'col-active-hot' : 'col-active-warm';
    document.querySelectorAll('.compare-table [data-col], .compare-table [data-col-head]').forEach((cell) => {
      const col = cell.dataset.col || cell.dataset.colHead;
      cell.classList.remove('col-active-warm', 'col-active-hot');
      if (col === state.funnel) {
        cell.classList.add(activeClass);
      }
    });
  }

  function updateStaffingUI() {
    const n = state.managersInShift;
    const shiftsPerWeek = state.schedule === '5_2' ? 5 : 6;
    const scheduleLabel = state.schedule === '5_2' ? '5/2' : '6/1';

    const hoursPerManager = REQUIRED_HOURS / n;
    const utilPct = Math.round((hoursPerManager / SHIFT_NORM) * 100);
    const capacityHours = n * SHIFT_NORM;
    const gapHours = capacityHours - REQUIRED_HOURS;

    let statusKey = 'balance';
    let statusText = 'Баланс';
    let fillColor = '#15803d';
    let textClass = 'text-ok';
    let explain = '';

    if (hoursPerManager > 7.3) {
      statusKey = 'deficit';
      statusText = 'Дефицит';
      fillColor = '#dc2626';
      textClass = 'text-danger';
      explain =
        `Перегрузка: ${fmt(hoursPerManager, 1)} ч полезной работы на менеджера при норме 7,0 ч (${utilPct}%). ` +
        `Для закрытия 48 ч/день без очереди нужно минимум 7 человек в смене.`;
    } else if (hoursPerManager < 6.0) {
      statusKey = 'reserve';
      statusText = 'Резерв';
      fillColor = '#0369a1';
      textClass = 'text-reserve';
      explain =
        `Запас мощности: ${fmt(hoursPerManager, 1)} ч на человека (${utilPct}%), буфер +${fmt(gapHours, 1)} ч/день. ` +
        `Смена спокойно гасит вечерние всплески, но в обычные дни часть оплаченного времени простаивает.`;
    } else {
      statusKey = 'balance';
      statusText = 'Баланс';
      fillColor = '#15803d';
      textClass = 'text-ok';
      explain =
        `Рабочая загрузка: ${fmt(hoursPerManager, 1)} ч на человека (${utilPct}% от нормы 7,0 ч). ` +
        `Команда закрывает суточную потребность 48 ч при условии сдвига смен под вечернее окно 18:30-22:30.`;
    }

    const baseExact = (DAYS_PER_WEEK * n) / shiftsPerWeek;
    const baseHeadcount = Math.ceil(baseExact);
    const reserveHeadcount = Math.ceil(baseHeadcount * (1 + RESERVE_RATE));

    document.getElementById('shift-value').textContent = String(n);
    document.getElementById('shift-slider').value = String(n);

    const badge = document.getElementById('status-badge');
    badge.className = `status-tag status-${statusKey}`;
    badge.innerHTML = `<i class="status-dot"></i>${statusText}`;

    const hoursEl = document.getElementById('calc-hours');
    hoursEl.textContent = `${fmt(hoursPerManager, 1)} ч`;
    hoursEl.className = `kpi-val kpi-val-lg mono ${textClass}`;
    document.getElementById('calc-util').textContent = `${utilPct}% от нормы 7,0 ч`;

    const sign = gapHours >= 0 ? '+' : '';
    const gapEl = document.getElementById('calc-gap');
    gapEl.textContent = `${sign}${fmt(gapHours, 1)} ч`;
    gapEl.className = `kpi-val kpi-val-lg mono ${textClass}`;
    document.getElementById('calc-capacity').textContent = `Емкость ${capacityHours} ч при спросе ${REQUIRED_HOURS} ч`;

    const cellHours = document.getElementById('cell-hours');
    const cellGap = document.getElementById('cell-gap');
    [cellHours, cellGap].forEach((c) => {
      c.classList.remove('kpi-cell-deficit', 'kpi-cell-balance', 'kpi-cell-reserve');
      c.classList.add(`kpi-cell-${statusKey}`);
    });

    document.getElementById('calc-base-label').textContent = `Базовый штат (${scheduleLabel})`;
    document.getElementById('calc-base').textContent = `${baseHeadcount} чел.`;
    document.getElementById('calc-base-sub').textContent = `7 дн x ${n} / ${shiftsPerWeek} = ${fmt(baseExact, 1)}`;

    document.getElementById('calc-reserve').textContent = `${reserveHeadcount} чел.`;
    document.getElementById('calc-reserve-sub').textContent = 'На отпуска и болезни (+20%)';

    // Capacity bar: 0..12 hours scale
    const widthPct = Math.max(4, Math.min(100, (hoursPerManager / 12) * 100));
    const fill = document.getElementById('gauge-fill');
    fill.style.width = `${widthPct}%`;
    fill.style.background = fillColor;

    document.getElementById('gauge-label').textContent = `${fmt(hoursPerManager, 1)} ч (${utilPct}% от нормы 7,0 ч)`;
    document.getElementById('status-explain').textContent = explain;

    document.querySelectorAll('[data-shift-preset]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.shiftPreset) === n);
    });

    document.querySelectorAll('#schedule-switcher [data-schedule]').forEach((btn) => {
      const active = btn.dataset.schedule === state.schedule;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  // Modal
  const modal = document.getElementById('rec-modal');
  let lastFocus = null;

  function openModal(trigger) {
    lastFocus = trigger || document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    document.getElementById('modal-close').focus();
  }

  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && typeof lastFocus.focus === 'function') {
      lastFocus.focus();
    }
  }

  // Events
  document.querySelectorAll('[data-period-group] [data-period]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.period = btn.dataset.period;
      updatePeriodUI();
    });
  });

  document.getElementById('toggle-launches').addEventListener('change', (e) => {
    state.showLaunches = e.target.checked;
    renderFlowChart();
  });

  document.querySelectorAll('#funnel-switcher [data-funnel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.funnel = btn.dataset.funnel;
      renderFunnel();
    });
  });

  document.getElementById('shift-slider').addEventListener('input', (e) => {
    state.managersInShift = Number(e.target.value);
    updateStaffingUI();
  });

  document.querySelectorAll('[data-shift-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.managersInShift = Number(btn.dataset.shiftPreset);
      updateStaffingUI();
    });
  });

  document.querySelectorAll('#schedule-switcher [data-schedule]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.schedule = btn.dataset.schedule;
      updateStaffingUI();
    });
  });

  document.querySelectorAll('[data-open-recommendation]').forEach((btn) => {
    btn.addEventListener('click', () => openModal(btn));
  });

  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-ok').addEventListener('click', closeModal);
  document.getElementById('modal-to-calc').addEventListener('click', () => {
    closeModal();
    document.getElementById('staffing').scrollIntoView({ behavior: 'smooth' });
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });

  // Init
  updatePeriodUI();
  updateStaffingUI();
})();

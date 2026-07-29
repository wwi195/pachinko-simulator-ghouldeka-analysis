'use strict';

function renderDayEndOptions() {
  const container = document.getElementById('day-end-group');
  container.innerHTML = DAY_END_OPTIONS.map((option) => `
    <label>
      <input type="radio" name="day-end" value="${option.value}" ${option.value === DEFAULT_DAY_END_MODE ? 'checked' : ''}>
      ${option.label}
    </label>
  `).join('');
}

function renderBorderTable() {
  const tbody = document.getElementById('border-table-body');
  tbody.innerHTML = BORDER_TABLE.map((row) => `
    <tr><td>${row.label}</td><td>${row.spins}回転</td></tr>
  `).join('');
}

function renderExchangeRateOptions() {
  const container = document.getElementById('exchange-rate-group');
  container.innerHTML = EXCHANGE_RATE_OPTIONS.map((option) => `
    <label>
      <input type="radio" name="exchange-rate" value="${option.yenPerBall}" ${option.yenPerBall === DEFAULT_EXCHANGE_YEN_PER_BALL ? 'checked' : ''}>
      ${option.label}
    </label>
  `).join('');
}

function readInputs() {
  const rawDayEnd = document.querySelector('input[name="day-end"]:checked').value;
  return {
    spinsPerManEn: Number(document.getElementById('spin-rate').value),
    dayEndMode: /^\d+$/.test(rawDayEnd) ? Number(rawDayEnd) : rawDayEnd,
    exchangeYenPerBall: Number(document.querySelector('input[name="exchange-rate"]:checked').value),
    settlementMode: document.querySelector('input[name="settlement-mode"]:checked').value,
    days: Number(document.getElementById('days').value),
  };
}

function formatYen(n) {
  return `${Math.round(n).toLocaleString('ja-JP')}円`;
}

let cumulativeChart = null;
let histogramChart = null;

function renderResults({ dailyProfits, snacksTotalYen, stockedBallsTotal, totalToushiYen, totalLeftoverYen }, settlementMode) {
  const cumulative = computeCumulative(dailyProfits);
  const summary = computeSummary(dailyProfits);
  const histogram = buildHistogram(dailyProfits);
  const outcomeCounts = computeOutcomeCounts(dailyProfits, DRAW_THRESHOLD_YEN);
  // In 貯玉モード, the banked balls are only redeemable in 500-yen units, so floor them
  // before folding them into the return-rate calc (and the chart's stock-adjusted endpoint).
  const flooredLeftoverYen = settlementMode === 'stock'
    ? floorToSettlementUnit(totalLeftoverYen)
    : totalLeftoverYen;
  const returnRate = computeReturnRate(dailyProfits, totalToushiYen, flooredLeftoverYen);
  const finalProfitYen = cumulative.length > 0 ? cumulative[cumulative.length - 1] : 0;

  const referenceLabel = settlementMode === 'cash'
    ? `お菓子になった合計金額: ${formatYen(snacksTotalYen)}`
    : `累計貯玉残高: ${Math.round(stockedBallsTotal).toLocaleString('ja-JP')}球（${formatYen(totalLeftoverYen)}相当）`;
  const referenceHeading = settlementMode === 'cash' ? '参考値（余り玉合計）' : '参考値';

  document.getElementById('summary-grid').innerHTML = `
    <div class="stat"><span class="stat-label">勝率</span><span class="stat-value">${(summary.winRate * 100).toFixed(1)}%</span></div>
    <div class="stat"><span class="stat-label">総還元率</span><span class="stat-value">${returnRate.toFixed(1)}%</span></div>
    <div class="stat"><span class="stat-label">最終収支</span><span class="stat-value">${formatYen(finalProfitYen)}</span></div>
    <div class="stat"><span class="stat-label">1日当たり最大利益</span><span class="stat-value">${formatYen(summary.maxProfit)}</span></div>
    <div class="stat"><span class="stat-label">1日当たり最大損失</span><span class="stat-value">${formatYen(summary.maxLoss)}</span></div>
    <div class="stat"><span class="stat-label">勝敗</span><span class="stat-value">${outcomeCounts.winDays}勝${outcomeCounts.lossDays}敗</span></div>
    <div class="stat"><span class="stat-label">引き分け日数（±1万円）</span><span class="stat-value">${outcomeCounts.drawDays}日</span></div>
    <div class="stat"><span class="stat-label">${referenceHeading}</span><span class="stat-value small">${referenceLabel}</span></div>
  `;

  const cumulativeWithStart = [0, ...cumulative];
  const chartLabels = cumulativeWithStart.map((_, i) => i);
  const blueData = [...cumulativeWithStart];
  // Thin the line out as the day count grows, or dense 1000-day runs turn into an unreadable blob.
  const cumulativeLineWidth = dailyProfits.length > 500 ? 1 : dailyProfits.length > 200 ? 1.5 : 2;
  const datasets = [{ label: '累積収支', data: blueData, borderColor: '#3b82f6', borderWidth: cumulativeLineWidth, pointRadius: 0 }];

  if (settlementMode === 'stock') {
    const lastIndex = cumulativeWithStart.length - 1;
    const lastValue = cumulativeWithStart[lastIndex];
    chartLabels.push('＋貯玉');
    blueData.push(null);
    const redData = chartLabels.map(() => null);
    redData[lastIndex] = lastValue;
    redData[lastIndex + 1] = lastValue + flooredLeftoverYen;
    datasets.push({ label: '貯玉加算後', data: redData, borderColor: '#dc2626', borderWidth: 2, pointRadius: 0 });
  }

  if (cumulativeChart) cumulativeChart.destroy();
  cumulativeChart = new Chart(document.getElementById('cumulative-chart'), {
    type: 'line',
    data: {
      labels: chartLabels,
      datasets,
    },
    options: {
      responsive: true,
      scales: {
        x: { title: { display: true, text: '経過日数' } },
        y: {
          title: { display: true, text: '円（万円単位）' },
          ticks: {
            callback: (value) => `${(value / 10000).toLocaleString('ja-JP')}万`,
          },
          grid: {
            color: (context) => (context.tick.value === 0 ? '#6b7280' : 'rgba(128, 128, 128, 0.2)'),
            lineWidth: (context) => (context.tick.value === 0 ? 2 : 1),
          },
        },
      },
    },
  });

  const bucketLabels = [
    HISTOGRAM_LOW_OUTLIER_LABEL,
    ...histogram.buckets.map((b) => b.label),
    HISTOGRAM_HIGH_OUTLIER_LABEL,
  ];
  const bucketCounts = [histogram.underflow, ...histogram.buckets.map((b) => b.count), histogram.overflow];

  if (histogramChart) histogramChart.destroy();
  histogramChart = new Chart(document.getElementById('histogram-chart'), {
    type: 'bar',
    data: {
      labels: bucketLabels,
      datasets: [{ label: '日数', data: bucketCounts, backgroundColor: '#3b82f6' }],
    },
    options: {
      responsive: true,
      scales: { y: { title: { display: true, text: '日数' } } },
    },
  });

  document.getElementById('daily-list').innerHTML = dailyProfits.map((profit, i) => {
    const cls = profit > 0 ? 'daily-win' : profit < 0 ? 'daily-loss' : '';
    return `<li class="${cls}">${i + 1}日目：${formatYen(profit)}</li>`;
  }).join('');
}

function handleSubmit(event) {
  event.preventDefault();
  const inputs = readInputs();
  const result = simulateDays(
    inputs.spinsPerManEn,
    inputs.dayEndMode,
    inputs.days,
    inputs.settlementMode,
    inputs.exchangeYenPerBall
  );
  document.getElementById('results').classList.remove('hidden');
  renderResults(result, inputs.settlementMode);
}

document.addEventListener('DOMContentLoaded', () => {
  renderDayEndOptions();
  renderBorderTable();
  renderExchangeRateOptions();
  document.getElementById('border-toggle').addEventListener('click', () => {
    document.getElementById('border-table').classList.toggle('hidden');
  });
  document.getElementById('daily-list-toggle').addEventListener('click', () => {
    document.getElementById('daily-list').classList.toggle('hidden');
  });
  document.getElementById('sim-form').addEventListener('submit', handleSubmit);
});

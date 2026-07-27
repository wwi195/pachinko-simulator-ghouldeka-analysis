'use strict';

function renderDailyCapOptions() {
  const container = document.getElementById('daily-cap-group');
  container.innerHTML = DAILY_SPIN_CAP_OPTIONS.map((cap) => `
    <label>
      <input type="radio" name="daily-cap" value="${cap}" ${cap === DEFAULT_DAILY_SPIN_CAP ? 'checked' : ''}>
      ${cap}回転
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
  return {
    spinsPerManEn: Number(document.getElementById('spin-rate').value),
    dailySpinCap: Number(document.querySelector('input[name="daily-cap"]:checked').value),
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

function renderResults({ dailyProfits, snacksTotalYen, stockedBallsTotal, totalToushiYen }, settlementMode, exchangeYenPerBall) {
  const cumulative = computeCumulative(dailyProfits);
  const summary = computeSummary(dailyProfits);
  const histogram = buildHistogram(dailyProfits);
  const outcomeCounts = computeOutcomeCounts(dailyProfits, DRAW_THRESHOLD_YEN);
  const totalLeftoverYen = settlementMode === 'cash' ? snacksTotalYen : stockedBallsTotal * exchangeYenPerBall;
  const returnRate = computeReturnRate(dailyProfits, totalToushiYen, totalLeftoverYen);

  const referenceLabel = settlementMode === 'cash'
    ? `お菓子になった合計金額: ${formatYen(snacksTotalYen)}`
    : `累計貯玉残高: ${Math.round(stockedBallsTotal).toLocaleString('ja-JP')}球（${formatYen(totalLeftoverYen)}相当）`;

  document.getElementById('summary-grid').innerHTML = `
    <div class="stat"><span class="stat-label">勝率</span><span class="stat-value">${(summary.winRate * 100).toFixed(1)}%</span></div>
    <div class="stat"><span class="stat-label">総還元率</span><span class="stat-value">${returnRate.toFixed(1)}%</span></div>
    <div class="stat"><span class="stat-label">最大利益</span><span class="stat-value">${formatYen(summary.maxProfit)}</span></div>
    <div class="stat"><span class="stat-label">最大損失</span><span class="stat-value">${formatYen(summary.maxLoss)}</span></div>
    <div class="stat"><span class="stat-label">勝敗</span><span class="stat-value">${outcomeCounts.winDays}勝${outcomeCounts.lossDays}敗</span></div>
    <div class="stat"><span class="stat-label">引き分け日数（±1万円）</span><span class="stat-value">${outcomeCounts.drawDays}日</span></div>
    <div class="stat"><span class="stat-label">参考値</span><span class="stat-value small">${referenceLabel}</span></div>
  `;

  const cumulativeWithStart = [0, ...cumulative];

  if (cumulativeChart) cumulativeChart.destroy();
  cumulativeChart = new Chart(document.getElementById('cumulative-chart'), {
    type: 'line',
    data: {
      labels: cumulativeWithStart.map((_, i) => i),
      datasets: [{ label: '累積収支', data: cumulativeWithStart, borderColor: '#3b82f6', pointRadius: 0 }],
    },
    options: {
      responsive: true,
      scales: {
        x: { title: { display: true, text: '経過日数' } },
        y: { title: { display: true, text: '円' } },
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
    inputs.dailySpinCap,
    inputs.days,
    inputs.settlementMode,
    inputs.exchangeYenPerBall
  );
  document.getElementById('results').classList.remove('hidden');
  renderResults(result, inputs.settlementMode, inputs.exchangeYenPerBall);
}

document.addEventListener('DOMContentLoaded', () => {
  renderDailyCapOptions();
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

import type { ChartSpec } from '@/types';

function formatValue(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: 2,
    notation: Math.abs(value) >= 10_000 ? 'compact' : 'standard',
  }).format(value);
}

export function ChartView({ chart }: { chart: ChartSpec }) {
  if (!chart.data.length) return null;
  if (chart.type === 'line') {
    const values = chart.data.map((item) => item.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const width = 440;
    const height = 170;
    const padding = 18;
    const points = chart.data
      .map((item, index) => {
        const x =
          chart.data.length === 1
            ? width / 2
            : padding + (index / (chart.data.length - 1)) * (width - padding * 2);
        const y =
          height - padding - ((item.value - min) / span) * (height - padding * 2);
        return `${x},${y}`;
      })
      .join(' ');
    return (
      <figure className="chart-view">
        <figcaption>{chart.title}</figcaption>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${chart.title}折线图`}
          className="line-chart"
        >
          <polyline points={points} fill="none" vectorEffect="non-scaling-stroke" />
          {chart.data.map((item, index) => {
            const [x, y] = points.split(' ')[index].split(',');
            return <circle key={`${item.label}-${index}`} cx={x} cy={y} r="3.2" />;
          })}
        </svg>
        <div className="chart-labels">
          {chart.data.map((item, index) => (
            <span key={`${item.label}-${index}`}>
              <b>{formatValue(item.value)}</b>
              {item.label}
            </span>
          ))}
        </div>
      </figure>
    );
  }

  const max = Math.max(...chart.data.map((item) => Math.abs(item.value)), 1);
  return (
    <figure className="chart-view">
      <figcaption>{chart.title}</figcaption>
      <div className="bar-chart" role="img" aria-label={`${chart.title}柱状图`}>
        {chart.data.map((item, index) => (
          <div className="bar-chart__item" key={`${item.label}-${index}`}>
            <span className="bar-chart__value">{formatValue(item.value)}</span>
            <div className="bar-chart__track">
              <span
                className="bar-chart__bar"
                style={{ height: `${Math.max(4, (Math.abs(item.value) / max) * 100)}%` }}
              />
            </div>
            <span className="bar-chart__label">{item.label}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

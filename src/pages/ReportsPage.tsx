import { useState } from 'react';
import { api } from '../api';
import { BarList, DailyBars, RunningTotals } from '../components/charts';
import { Empty, LoadError, Panel, Spinner } from '../components/ui';
import { addDays, dayMonth, duration, inr, monthName, monthRange, num, plural, shiftMonth, shortDay, todayLocal } from '../lib/format';
import { BranchPicker } from '../components/BranchSwitch';
import { useBranch } from '../lib/branch';
import { useLoad } from '../lib/useLoad';
import type { PaymentFlow, Report } from '../types';

type Preset = 'today' | 'week' | 'month' | 'last-month' | 'custom';

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: '7 days' },
  { id: 'month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'custom', label: 'Custom' },
];

function rangeFor(preset: Preset, custom: { from: string; to: string }) {
  const today = todayLocal();
  const month = today.slice(0, 7);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: monthRange(month).from, to: today };
    case 'last-month':
      return monthRange(shiftMonth(month, -1));
    case 'custom':
      return custom;
  }
}

/** Short rupees for chart axes: ₹1.2k */
function axisInr(n: number): string {
  if (n >= 100000) return `₹${(n / 100000).toFixed(n % 100000 ? 1 : 0)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k`;
  return `₹${n}`;
}

export function ReportsPage() {
  const [preset, setPreset] = useState<Preset>('week');
  const [custom, setCustom] = useState({ from: addDays(todayLocal(), -29), to: todayLocal() });
  const range = rangeFor(preset, custom);
  // '' = every branch together. Its own choice, apart from the branch this device sells at
  const { branches } = useBranch();
  const [branch, setBranch] = useState('');
  const report = useLoad(() => api.report(range.from, range.to, branch), [range.from, range.to, branch], `report:${range.from}:${range.to}:${branch}`);
  const r = report.data;

  return (
    <div className="page">
      <div className="title-row">
        <div>
          <h1>Reports</h1>
          <p className="subtitle">{range.from === range.to ? shortDay(range.from) : `${shortDay(range.from)} – ${shortDay(range.to)}`}</p>
        </div>
      </div>

      <TillNow />

      <div className="range-bar">
        <div className="segmented" role="tablist" aria-label="Date range">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={preset === p.id} className={preset === p.id ? 'is-on' : ''} onClick={() => setPreset(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        {branches.length > 1 && (
          <BranchPicker label="Branch" options={[{ id: '', name: 'All branches' }, ...branches]} value={branch} onChange={setBranch} />
        )}
        {preset === 'custom' && (
          <div className="custom-range">
            <input
              type="date"
              className="input"
              aria-label="From"
              value={custom.from}
              max={custom.to}
              onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })}
            />
            <span aria-hidden="true">to</span>
            <input
              type="date"
              className="input"
              aria-label="To"
              value={custom.to}
              min={custom.from}
              max={todayLocal()}
              onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })}
            />
          </div>
        )}
      </div>

      {report.error && !r ? (
        <LoadError message={report.error} onRetry={report.reload} />
      ) : !r ? (
        <div className="page-loading">
          <Spinner />
        </div>
      ) : (
        <ReportBody r={r} loading={report.loading} />
      )}
    </div>
  );
}

/** "1 Oct", or "1 Oct 2025" when it was another year */
function sinceLabel(day: string): string {
  return day.slice(0, 4) === todayLocal().slice(0, 4) ? dayMonth(day) : `${dayMonth(day)} ${day.slice(0, 4)}`;
}

/** Every month from the first one with a sale or purchase up to this one, newest first, grouped by year. */
function monthsSince(first: string | null): { year: string; months: string[] }[] {
  const now = todayLocal().slice(0, 7);
  const start = first ? first.slice(0, 7) : now;
  const groups: { year: string; months: string[] }[] = [];
  for (let m = now; m >= start; m = shiftMonth(m, -1)) {
    const year = m.slice(0, 4);
    if (groups.at(-1)?.year !== year) groups.push({ year, months: [] });
    groups.at(-1)!.months.push(m);
  }
  return groups;
}

/**
 * The whole business so far, whatever dates are picked below: money in, money out, and what is left.
 * A month can be picked instead, for the same summary of just that month.
 */
function TillNow() {
  // '' = till now
  const [month, setMonth] = useState('');
  // '' = every branch. Purchases are shared, so one branch shows its sales only
  const { branches } = useBranch();
  const [branch, setBranch] = useState('');
  const all = useLoad(() => api.allTime(month, branch), [month, branch], `all-time:${month}:${branch}`);
  const a = all.data;
  const oneBranch = Boolean(a?.branchId);
  // When the business started, from the till-now figures of every branch; it sets which months can be picked
  const [start, setStart] = useState<string | null>(null);
  if (a && !a.month && !a.branchId && a.since !== start) setStart(a.since);

  const monthPicker = (
    <select className="input till-now-month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Show figures for">
      <option value="">Till now{start ? ` (since ${sinceLabel(start)})` : ''}</option>
      {monthsSince(start).map((g) => (
        <optgroup key={g.year} label={g.year}>
          {g.months.map((m) => (
            <option key={m} value={m}>
              {monthName(m)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
  const picker = (
    <div className="till-now-filters">
      {branches.length > 1 && <BranchPicker label="Branch" options={[{ id: '', name: 'All branches' }, ...branches]} value={branch} onChange={setBranch} />}
      {monthPicker}
    </div>
  );

  return (
    <Panel title={month ? monthName(month) : 'Till now'} id="till-now" className="till-now" aside={picker}>
      {all.error && !a ? (
        <LoadError message={all.error} onRetry={all.reload} />
      ) : !a ? (
        <Spinner />
      ) : month && a.orderCount === 0 && (oneBranch || a.spent === 0) ? (
        <Empty>{oneBranch ? `No sales at this branch in ${monthName(month)}.` : `No sales or purchases in ${monthName(month)}.`}</Empty>
      ) : (
        <dl className={`till-now-sum ${all.loading ? 'is-loading' : ''}`}>
          <div>
            <dt>
              Sold
              <span className="meta"> · {plural(a.units, 'tiramisu', 'tiramisu')}</span>
            </dt>
            <dd>{inr(a.sold)}</dd>
          </div>
          {/* Where the money came in: the two always add up to Sold. An older server does not send them yet */}
          {a.cash !== undefined && a.online !== undefined && (
            <>
              <div className="till-now-part">
                <dt>
                  <i className="swatch swatch-cash" aria-hidden="true" />
                  Cash
                </dt>
                <dd>{inr(a.cash)}</dd>
              </div>
              <div className="till-now-part">
                <dt>
                  <i className="swatch swatch-online" aria-hidden="true" />
                  Online
                </dt>
                <dd>{inr(a.online)}</dd>
              </div>
            </>
          )}
          {a.discount !== undefined && (
            <div className="till-now-part">
              <dt>
                Discounts given
                {/* Sold is already after discounts, so this is shown, not taken off again */}
                <span className="meta"> · {a.discountOrders ? `on ${plural(a.discountOrders, 'order')}, ` : ''}already off Sold</span>
              </dt>
              <dd>{inr(a.discount)}</dd>
            </div>
          )}
          {/* Purchases are shared by every branch, so spend and profit only make sense for all of them */}
          {!oneBranch && (
            <>
              <div>
                <dt>Spent on purchases</dt>
                <dd>−{inr(a.spent)}</dd>
              </div>
              <div className="till-now-profit">
                <dt>
                  {a.profit < 0 ? 'Loss' : 'Profit'}
                  {/* Share of the takings that is left after purchases (the margin) */}
                  {a.sold > 0 && (
                    <span className="till-now-pct">
                      <strong>{((Math.abs(a.profit) / a.sold) * 100).toFixed(1)}%</strong> of what you sold
                    </span>
                  )}
                </dt>
                <dd className={a.profit < 0 ? 'is-bad' : a.profit > 0 ? 'is-good' : ''}>{a.profit < 0 ? `−${inr(-a.profit)}` : inr(a.profit)}</dd>
              </div>
            </>
          )}
        </dl>
      )}
      {a && oneBranch && <p className="meta">Purchases are shared by every branch, so spend and profit show under All branches.</p>}
    </Panel>
  );
}

function ReportBody({ r, loading }: { r: Report; loading: boolean }) {
  const t = r.totals;
  // One branch picked: sales only. Purchases are shared by every branch, so they are not split
  const oneBranch = Boolean(r.branchId);
  const activeDays = r.days.filter((d) => d.orderCount > 0 || (!oneBranch && d.spend > 0) || d.workedMs > 0);
  const multiDay = r.days.length > 1;
  const cashShare = t.net > 0 ? Math.round((t.cash / t.net) * 100) : 0;

  let finding = 'No sales or purchases in these dates yet.';
  if (t.orderCount > 0 || (!oneBranch && t.spend > 0)) {
    finding = `${plural(t.units, 'tiramisu', 'tiramisu')} sold`;
    if (t.stallDays > 1) finding += ` over ${t.stallDays} stall days`;
    if (t.workedMs > 0) finding += ` in ${duration(t.workedMs)} at the stall`;
    finding += '.';
  }
  if (t.daysOff > 0) finding += ` ${plural(t.daysOff, 'day')} off.`;

  return (
    <div className={`report ${loading ? 'is-loading' : ''}`}>
      <p className="finding">{finding}</p>
      {oneBranch && <p className="meta">Purchases are shared by every branch, so they show under All branches.</p>}


      <div className="report-grid">
        {multiDay && (
          <Panel title="Takings by day" id="by-day" className="span-3">
            <DailyBars
              label="Takings per day"
              format={inr}
              axisFormat={axisInr}
              days={r.days.map((d) => ({
                day: d.day,
                value: d.net,
                tick: r.days.length > 10 ? dayMonth(d.day).split(' ')[0] : shortDay(d.day).split(',')[0],
                detail: `${shortDay(d.day)} · ${plural(d.units, 'tiramisu', 'tiramisu')}${d.workedMs ? ` · ${duration(d.workedMs)}` : ''}`,
              }))}
            />
          </Panel>
        )}

        {!oneBranch && <BuySellPanel r={r} />}

        <Panel title="Flavours" id="flavours">
          {t.units === 0 ? (
            <Empty>Nothing sold in these dates.</Empty>
          ) : (
            <BarList rows={r.products.map((p) => ({ label: p.name, value: p.units, sub: inr(p.gross) }))} format={(n) => `${num(n)} sold`} />
          )}
        </Panel>

        <Panel title="Cash and online" id="payments">
          {t.net === 0 ? (
            <Empty>No payments in these dates.</Empty>
          ) : (
            <>
              <div className="split-bar" role="img" aria-label={`${cashShare}% cash, ${100 - cashShare}% online`}>
                <span className="split-cash" style={{ width: `${cashShare}%` }} />
                <span className="split-online" style={{ width: `${100 - cashShare}%` }} />
              </div>
              <dl className="split-legend">
                <div>
                  <dt>
                    <i className="swatch swatch-cash" aria-hidden="true" />
                    Cash · {cashShare}%
                  </dt>
                  <dd>{inr(t.cash)}</dd>
                </div>
                <div>
                  <dt>
                    <i className="swatch swatch-online" aria-hidden="true" />
                    Online · {100 - cashShare}%
                  </dt>
                  <dd>{inr(t.online)}</dd>
                </div>
                <div>
                  <dt>Discounts given</dt>
                  <dd>{t.discount > 0 ? `−${inr(t.discount)}` : inr(0)}</dd>
                </div>
              </dl>
            </>
          )}
        </Panel>

        {!oneBranch && (
          <Panel title="Purchases by item" id="spend" className="tablet-wide" aside={t.spend > 0 ? <span className="meta">{inr(t.spend)} in all</span> : null}>
            {r.spendByItem.length === 0 ? (
              <Empty>No purchases in these dates.</Empty>
            ) : (
              <BarList rows={r.spendByItem.map((s) => ({ label: s.item, value: s.amount }))} format={inr} />
            )}
          </Panel>
        )}

        {!oneBranch && r.byPayment && <PaymentFlowPanel flows={r.byPayment} />}

        <Panel title="Day by day" id="days" className="span-3">
          {activeDays.length === 0 ? (
            <Empty>No stall days in these dates.</Empty>
          ) : (
            <DayTable r={r} days={[...activeDays].reverse()} />
          )}
        </Panel>
      </div>
    </div>
  );
}

function signedInr(n: number): string {
  return n < 0 ? `−${inr(-n)}` : inr(n);
}

/** What was spent on purchases set against what was sold, in the same dates. */
function BuySellPanel({ r }: { r: Report }) {
  const t = r.totals;
  const gap = t.net - t.spend;
  const multiDay = r.days.length > 1;

  let finding = 'No sales or purchases in these dates.';
  if (t.spend === 0 && t.net > 0) finding = `No purchases in these dates, so all ${inr(t.net)} of takings is ahead of spending.`;
  else if (t.net === 0 && t.spend > 0) finding = `${inr(t.spend)} spent on purchases and nothing sold yet in these dates.`;
  else if (gap >= 0 && t.spend > 0) finding = `For every ₹100 spent on purchases, you took ₹${num(Math.round((t.net / t.spend) * 100))} in sales.`;
  else if (gap < 0) finding = `You spent ${inr(-gap)} more on purchases than you sold. Often a stock-up that later days sell through.`;

  // Running totals, so a stock-up on one day can be set against the sales of the days after it
  const sold: number[] = [];
  const bought: number[] = [];
  r.days.forEach((d, i) => {
    sold.push((sold[i - 1] ?? 0) + d.net);
    bought.push((bought[i - 1] ?? 0) + d.spend);
  });

  return (
    <Panel title="Purchases vs sales" id="buy-sell" className="span-3">
      <p className="compare-finding">{finding}</p>

      <dl className="kpi-strip is-flat">
        <div>
          <dt>Sold</dt>
          <dd>{inr(t.net)}</dd>
          <dd className="kpi-sub">{plural(t.units, 'tiramisu', 'tiramisu')}</dd>
        </div>
        <div>
          <dt>Spent on purchases</dt>
          <dd>{inr(t.spend)}</dd>
          <dd className="kpi-sub">{t.net > 0 && t.spend > 0 ? `${Math.round((t.spend / t.net) * 100)}% of takings` : '–'}</dd>
        </div>
        <div>
          <dt>Sold minus spent</dt>
          <dd className={gap < 0 ? 'is-bad' : gap > 0 ? 'is-good' : ''}>{signedInr(gap)}</dd>
          <dd className="kpi-sub">{gap < 0 ? 'Spent more than sold' : gap > 0 ? 'Sold more than spent' : 'Even'}</dd>
        </div>
        <div>
          <dt>Spent per tiramisu sold</dt>
          <dd>{t.units > 0 && t.spend > 0 ? inr(Math.round((t.spend / t.units) * 100) / 100) : <span className="dash">–</span>}</dd>
          <dd className="kpi-sub">{t.units > 0 ? `Sold at ${inr(Math.round((t.net / t.units) * 100) / 100)} each` : '–'}</dd>
        </div>
      </dl>

      {multiDay && (t.net > 0 || t.spend > 0) && (
        <RunningTotals
          label="Running totals of sales and purchases by day"
          format={inr}
          axisFormat={axisInr}
          days={r.days.map((d) => ({
            day: d.day,
            tick: r.days.length > 10 ? dayMonth(d.day).split(' ')[0] : shortDay(d.day).split(',')[0],
            detail: shortDay(d.day),
          }))}
          series={[
            { id: 'sold', label: 'Sold so far', className: 'series-sold', values: sold },
            { id: 'bought', label: 'Spent so far', className: 'series-bought', values: bought },
          ]}
          describe={(i) => {
            const diff = sold[i] - bought[i];
            return diff >= 0 ? `${inr(diff)} ahead` : `${inr(-diff)} behind`;
          }}
        />
      )}

      {r.spendByItem.length > 0 && t.units > 0 && (
        <div className="compare-items">
          <h3 className="sheet-subhead">Each purchase item against what you sold</h3>
          <BarList
            rows={r.spendByItem.map((s) => ({
              label: s.item,
              value: s.amount,
              sub: `${inr(Math.round((s.amount / t.units) * 100) / 100)} per tiramisu${t.net > 0 ? ` · ${Math.round((s.amount / t.net) * 100)}% of takings` : ''}`,
            }))}
            format={inr}
          />
        </div>
      )}
    </Panel>
  );
}

/** For cash and for online: what came in from sales, what went out on purchases, and what is left. */
function PaymentFlowPanel({ flows }: { flows: NonNullable<Report['byPayment']> }) {
  const { cash, online, unmarked } = flows;
  const nothing = cash.sold + cash.spent + online.sold + online.spent + unmarked.spent === 0;

  const left = (f: PaymentFlow) => f.sold - f.spent;
  let finding = '';
  if (!nothing) {
    const part = (label: string, f: PaymentFlow) => {
      const l = left(f);
      if (f.sold === 0 && f.spent === 0) return `nothing by ${label}`;
      return l >= 0 ? `${inr(l)} more came in by ${label} than went out` : `${inr(-l)} more went out by ${label} than came in`;
    };
    finding = `${part('cash', cash)}, and ${part('online', online)}.`;
    finding = finding[0].toUpperCase() + finding.slice(1);
  }

  return (
    <Panel title="Cash and online: in and out" id="money-flow" className="span-3">
      {nothing ? (
        <Empty>No sales or purchases in these dates.</Empty>
      ) : (
        <>
          <p className="compare-finding">{finding}</p>
          <div className="flow-grid">
            <FlowCard label="Cash" swatch="swatch-cash" f={cash} />
            <FlowCard label="Online" swatch="swatch-online" f={online} />
          </div>
          {unmarked.spent > 0 && (
            <p className="flow-note">
              {unmarked.purchases === 1
                ? `1 purchase worth ${inr(unmarked.spent)} is not marked as cash or online, so it is left out above. Edit it on the Purchases page to choose one.`
                : `${plural(unmarked.purchases, 'purchase')} worth ${inr(unmarked.spent)} are not marked as cash or online, so they are left out above. Edit them on the Purchases page to choose one.`}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

function FlowCard({ label, swatch, f }: { label: string; swatch: string; f: PaymentFlow }) {
  const l = f.sold - f.spent;
  const top = Math.max(f.sold, f.spent, 1);
  return (
    <section className="flow-card" aria-label={label}>
      <h3 className="flow-head">
        <i className={`swatch ${swatch}`} aria-hidden="true" />
        {label}
      </h3>
      <dl className="flow-rows">
        <div>
          <dt>
            Came in from sales
            <span className="meta">{plural(f.orders, 'order')}</span>
          </dt>
          <dd>{inr(f.sold)}</dd>
        </div>
        <div className="flow-bar" aria-hidden="true">
          <span className="flow-in" style={{ width: `${(f.sold / top) * 100}%` }} />
        </div>
        <div>
          <dt>
            Went out on purchases
            <span className="meta">{plural(f.purchases, 'purchase')}</span>
          </dt>
          <dd>{f.spent > 0 ? `−${inr(f.spent)}` : inr(0)}</dd>
        </div>
        <div className="flow-bar" aria-hidden="true">
          <span className="flow-out" style={{ width: `${(f.spent / top) * 100}%` }} />
        </div>
        <div className="flow-left">
          <dt>{l < 0 ? 'Spent more than came in' : 'Left after purchases'}</dt>
          <dd className={l < 0 ? 'is-bad' : l > 0 ? 'is-good' : ''}>{signedInr(l)}</dd>
        </div>
      </dl>
    </section>
  );
}

function DayTable({ r, days }: { r: Report; days: Report['days'] }) {
  // Spending is for every branch together, so it is left out when one branch is picked
  const money = !r.branchId;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col" className="num">
              Stall time
            </th>
            {r.products.map((p) => (
              <th key={p.productId} scope="col" className="num">
                {p.name}
              </th>
            ))}
            <th scope="col" className="num">
              Per hour
            </th>
            <th scope="col" className="num">
              Cash
            </th>
            <th scope="col" className="num">
              Online
            </th>
            <th scope="col" className="num">
              Discount
            </th>
            <th scope="col" className="num">
              Takings
            </th>
            {money && (
              <>
                <th scope="col" className="num">
                  Spent
                </th>
                <th scope="col" className="num">
                  Used
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const rate = d.workedMs >= 5 * 60_000 ? d.units / (d.workedMs / 3_600_000) : null;
            return (
              <tr key={d.day}>
                <th scope="row">{shortDay(d.day)}</th>
                <td className="num">{d.workedMs ? duration(d.workedMs) : <span className="dash">–</span>}</td>
                {r.products.map((p) => (
                  <td key={p.productId} className="num">
                    {num(d.unitsByProduct[p.productId] ?? 0)}
                  </td>
                ))}
                <td className="num">{rate === null ? <span className="dash">–</span> : rate.toFixed(1)}</td>
                <td className="num">{inr(d.cash)}</td>
                <td className="num">{inr(d.online)}</td>
                <td className="num">{d.discount ? `−${inr(d.discount)}` : inr(0)}</td>
                <td className="num strong">{inr(d.net)}</td>
                {money && (
                  <>
                    <td className="num">{inr(d.spend)}</td>
                    <td className="num">{d.usedCost ? inr(d.usedCost) : <span className="dash">–</span>}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Phone: each day as a two-line row */}
      <ul className="day-rows">
        {days.map((d) => (
          <li key={d.day}>
            <div className="day-row-main">
              <strong>{shortDay(d.day)}</strong>
              <span className="num strong">{inr(d.net)}</span>
            </div>
            <div className="day-row-sub">
              <span>
                {r.products.map((p) => `${num(d.unitsByProduct[p.productId] ?? 0)} ${p.name}`).join(' · ')}
                {d.workedMs ? ` · ${duration(d.workedMs)}` : ''}
              </span>
              <span className="num">
                Cash {inr(d.cash)} · Online {inr(d.online)}
                {money && d.spend ? ` · Spent ${inr(d.spend)}` : ''}
                {money && d.usedCost ? ` · Used ${inr(d.usedCost)}` : ''}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

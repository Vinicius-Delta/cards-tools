/** The chart's view: a button that opens one small picture per chart, like the motion picker. */
import { createContext, useContext, useId, useState } from 'react';
import { accentOf, funnelRows } from '../cards/blocks/chart';
import type { FaceTheme } from '../engine/types';
import { fromOklch, mix, toOklch } from '../project/color';
import { EDITORIAL_THEME } from '../project/schema';
import { Popover, usePopover } from './Popover';

/** The colors of the card being edited: the pictures are drawn in them. */
export const TileThemeContext = createContext<FaceTheme | undefined>(undefined);

const times = <T,>(n: number, fn: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => fn(i));

/** A stack of isometric blocks, its lowest point at (x, y). */
function Tower({ x, y, blocks, color }: { x: number; y: number; blocks: number; color: string }): React.JSX.Element {
  const o = toOklch(color);
  const shade = (l: number): string => fromOklch(Math.min(0.97, Math.max(0.05, o.l + l)), o.c, o.h);
  const a = 6;
  const d = a / 2;
  const h = 1.9;
  return (
    <>
      {times(blocks, (i) => {
        const b = y - i * (h + 0.5);
        return (
          <g key={i}>
            <path d={`M${x - a} ${b - d}L${x} ${b}V${b - h}L${x - a} ${b - d - h}Z`} fill={shade(0)} />
            <path d={`M${x} ${b}L${x + a} ${b - d}V${b - d - h}L${x} ${b - h}Z`} fill={shade(-0.09)} />
            <path d={`M${x - a} ${b - d - h}L${x} ${b - h}L${x + a} ${b - d - h}L${x} ${b - 2 * d - h}Z`} fill={shade(0.1)} />
          </g>
        );
      })}
    </>
  );
}

/** What each view looks like, without its words, inside a 58×77 tile. */
function Art({ view, theme }: { view: string; theme: FaceTheme }): React.JSX.Element {
  const id = useId();
  const accent = accentOf({ theme });
  const tone = (k: number): string => mix(theme.top, theme.ink, k);
  const dots = (cx: number, cy: number, r: number, fill: string, key?: React.Key): React.JSX.Element => <circle key={key} cx={cx} cy={cy} r={r} fill={fill} />;
  switch (view) {
    case 'towers':
      return (
        <>
          <ellipse cx="20" cy="54" rx="8" ry="3.5" fill={tone(0.1)} />
          <ellipse cx="39" cy="54" rx="8" ry="3.5" fill={tone(0.1)} />
          <Tower x={20} y={56} blocks={3} color={tone(0.42)} />
          <Tower x={39} y={56} blocks={12} color={accent} />
        </>
      );
    case 'calendar':
      return <>{times(28, (i) => <rect key={i} x={9.1 + (i % 7) * 5.8} y={27.3 + Math.floor(i / 7) * 5.8} width="5" height="5" rx="1.1" fill={i < 2 ? accent : i < 14 ? tone(0.42) : tone(0.1)} />)}</>;
    case 'funnel': {
      const rows = funnelRows([1000, 400, 120]);
      return <>{rows.flatMap((n, r) => times(n, (i) => dots(29 - ((n - 1) * 4.4) / 2 + i * 4.4, 18.7 + r * 4.4, 1.7, r >= 8 ? accent : tone(0.36), `${r}.${i}`)))}</>;
    }
    case 'receipt':
      return (
        <>
          <path d="M11 46V61H47V46" fill="none" stroke={tone(0.3)} strokeWidth="0.7" strokeDasharray="2 1.6" />
          <path d={`M11 17H47V46${times(12, (i) => `L${47 - (i + 1) * 3} ${i % 2 ? 46 : 48}`).join('')}Z`} fill={mix(theme.top, '#ffffff', 0.75)} />
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <rect x="14" y={21 + i * 6} width="2.4" height="2.8" rx="0.6" fill={accent} />
              <rect x="19" y={21 + i * 6} width={[13, 19, 16][i]} height="2.8" rx="1" fill={theme.ink} />
            </g>
          ))}
          <path d="M14 39.5H44" stroke={tone(0.3)} strokeWidth="0.6" strokeDasharray="1.6 1.2" />
          <rect x="14" y="42" width="9" height="2" rx="1" fill={tone(0.42)} />
          <rect x="40" y="41" width="3.4" height="4" rx="0.8" fill={theme.ink} />
        </>
      );
    case 'race':
      return (
        <>
          {[30, 47].map((y) => times(7, (i) => dots(11 + i * 5, y, 0.8, tone(0.25), `${y}.${i}`)))}
          <circle cx="22" cy="30" r="3.4" fill="none" stroke={accent} strokeWidth="1.2" />
          {dots(46, 30, 4, tone(0.42))}
          {dots(46, 47, 4, accent)}
        </>
      );
    case 'shrink':
      return (
        <>
          <rect x="11" y="20" width="36" height="36" rx="3" fill="none" stroke={tone(0.42)} strokeWidth="1" strokeDasharray="3 2.4" />
          <rect x="11" y="40" width="16" height="16" rx="3" fill={accent} />
        </>
      );
    case 'curve':
      return (
        <>
          <defs>
            <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={accent} stopOpacity="0.4" />
              <stop offset="1" stopColor={accent} stopOpacity="0" />
            </linearGradient>
            <radialGradient id={`${id}b`} cx="0.35" cy="0.3" r="0.75">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="1" stopColor={accent} />
            </radialGradient>
          </defs>
          <path d="M11 50C17 47 22 46 28 44S39 34 46 27V60H11Z" fill={`url(#${id}a)`} />
          <path d="M11 50C17 47 22 46 28 44S39 34 46 27" fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
          {dots(11, 50, 1.6, accent)}
          {dots(28, 44, 1.6, accent)}
          <circle cx="46" cy="27" r="4" fill={`url(#${id}b)`} />
          <rect x="35" y="15" width="15" height="6" rx="3" fill={accent} />
        </>
      );
    default:
      return <>{times(100, (i) => dots(11 + (i % 10) * 4, 20.5 + Math.floor(i / 10) * 4, 1.45, i < 73 ? accent : tone(0.13), i))}</>;
  }
}

function ChartTile({ view, theme }: { view: string; theme: FaceTheme }): React.JSX.Element {
  return (
    <span className="ctile" aria-hidden="true">
      <svg viewBox="0 0 58 77">
        <rect className="face" x="5" y="8" width="48" height="61" rx="4" fill={theme.top} />
        <Art view={view} theme={theme} />
      </svg>
    </span>
  );
}

export function ChartPicker({ label, options, labels, value, onChange }: { label: string; options: string[]; labels?: string[]; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const pop = usePopover();
  const theme = useContext(TileThemeContext) ?? Object.values(EDITORIAL_THEME.palettes)[0];
  const [tip, setTip] = useState<{ name: string; x: number } | null>(null);
  const nameOf = (o: string): string => labels?.[options.indexOf(o)] ?? o;
  const show = (o: string) => (e: React.SyntheticEvent<HTMLElement>) => setTip({ name: nameOf(o), x: e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2 });
  return (
    <>
      <div className="row">
        <span>{label}</span>
        <button type="button" className="picker themepick chartpick" aria-label={`${label}: ${nameOf(value)}`} aria-haspopup="dialog" aria-expanded={pop.open?.id === 'chart'} onClick={(e) => pop.toggle('chart', e)}>
          <ChartTile view={value} theme={theme} />
          {nameOf(value)}
          <i aria-hidden="true">⌄</i>
        </button>
      </div>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label={label} className="themes charts" focus={pop.open.focus} onClose={pop.close}>
          {tip ? (
            <span className="tip" style={{ left: tip.x }}>
              {tip.name}
            </span>
          ) : null}
          {options.map((o) => (
            <button
              key={o}
              type="button"
              aria-label={nameOf(o)}
              aria-pressed={o === value}
              data-autofocus={o === value || undefined}
              onMouseEnter={show(o)}
              onMouseLeave={() => setTip(null)}
              onFocus={show(o)}
              onBlur={() => setTip(null)}
              onClick={() => {
                pop.close(true);
                setTip(null);
                onChange(o);
              }}
            >
              <ChartTile view={o} theme={theme} />
            </button>
          ))}
        </Popover>
      ) : null}
    </>
  );
}

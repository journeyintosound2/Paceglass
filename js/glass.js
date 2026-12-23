// The glass drawing used everywhere: the big tap-as-you-go glass, calendar days and the week strip.
// Drawn in a 100 x 100 box and stretched to fit, with non-scaling strokes so lines stay crisp.
//
// Small glasses are flat and simple. The big one on the Today screen is drawn with `fancy: true`:
// a gradient liquid with a slow wave on top, a few bubbles, a shine down the side, and an
// optional dashed line for "tonight's plan".

const SHAPE = 'M6,4 L94,4 L85,92 Q84,98 78,98 L22,98 Q16,98 15,92 Z';
const INNER_TOP = 4;
const INNER_H = 94;
let uid = 0;

const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

/** A strip of wave, two glass-widths long, so sliding it by one wavelength loops seamlessly. */
function wavePath(amp, period, y) {
  let d = `M-100,${y}`;
  for (let x = -100; x < 200; x += period) {
    d += ` q${period / 4},${-amp} ${period / 2},0 t${period / 2},0`;
  }
  return `${d} V${y + 10} H-100 Z`;
}

/**
 * @param {object} o
 * @param {number} o.level  0..1 how full the glass is
 * @param {'drink'|'over'|'af'|'empty'|'future'} o.kind
 * @param {string} [o.title] accessible name; omit for decorative use
 * @param {boolean} [o.fancy] the animated version for the Today screen
 * @param {number|null} [o.cap] 0..1 where to draw the "tonight's plan" line
 */
export function glassSVG({ level = 0, kind = 'drink', title = '', className = '', fancy = false, cap = null } = {}) {
  const id = `pg-clip-${++uid}`;
  const lv = clamp01(level);
  const shift = (1 - lv) * INNER_H;
  const a11y = title ? `role="img" aria-label="${title.replace(/"/g, '&quot;')}"` : 'aria-hidden="true" focusable="false"';
  const hasLiquid = kind === 'drink' || kind === 'over';
  const capY = cap != null && cap > 0 && cap < 1 ? INNER_TOP + (1 - clamp01(cap)) * INNER_H : null;
  const liquid = !hasLiquid ? '' : fancy
    ? `<g class="fill ${lv > 0 ? '' : 'is-empty'}" style="transform:translateY(${shift}px)">
        <path class="wave wave-back" d="${wavePath(2.2, 40, INNER_TOP + 1)}"/>
        <rect class="liquid" x="0" y="${INNER_TOP + 2}" width="100" height="${INNER_H + 4}" fill="url(#${id}-g)"/>
        <path class="wave wave-front" d="${wavePath(1.8, 50, INNER_TOP + 2)}" fill="url(#${id}-g)"/>
        <circle class="bubble b1" cx="34" cy="70" r="1.6"/><circle class="bubble b2" cx="58" cy="82" r="1.1"/><circle class="bubble b3" cx="68" cy="60" r="1.4"/>
      </g>`
    : `<g class="fill" style="transform:translateY(${shift}px)">
        <rect class="liquid" x="0" y="${INNER_TOP}" width="100" height="${INNER_H}"/>
        <rect class="meniscus" x="0" y="${INNER_TOP}" width="100" height="${lv > 0 ? 4 : 0}"/>
      </g>`;
  return `<svg class="glass-svg ${kind} ${fancy ? 'fancy' : ''} ${className}" viewBox="0 0 100 100" preserveAspectRatio="none" ${a11y}>
    <defs>
      <clipPath id="${id}"><path d="${SHAPE}"/></clipPath>
      ${fancy ? `<linearGradient id="${id}-g" x1="0" y1="0" x2="0" y2="1"><stop class="g-top" offset="0"/><stop class="g-bottom" offset="1"/></linearGradient>` : ''}
    </defs>
    <g clip-path="url(#${id})">
      ${kind === 'af' ? '<rect class="clear" x="0" y="0" width="100" height="100"/>' : ''}
      ${fancy ? '<rect class="glass-back" x="0" y="0" width="100" height="100"/>' : ''}
      ${liquid}
      ${capY != null ? `<line class="cap-line" x1="0" x2="100" y1="${capY}" y2="${capY}"/>` : ''}
      ${fancy ? '<path class="shine" d="M17,10 L22,10 L27,84 L23.5,84 Z"/>' : ''}
    </g>
    <path class="rim" d="${SHAPE}"/>
    ${kind === 'af' ? '<path class="tick" d="M34,50 L46,62 L68,36"/>' : ''}
  </svg>`;
}

/** Update an existing glass in place so the liquid animates instead of re-rendering. */
export function setGlassLevel(svg, level, kind) {
  if (!svg) return;
  const lv = clamp01(level);
  const shift = (1 - lv) * INNER_H;
  svg.classList.remove('drink', 'over', 'af', 'empty', 'future');
  svg.classList.add(kind);
  const fill = svg.querySelector('.fill');
  if (fill) {
    fill.style.transform = `translateY(${shift}px)`;
    fill.classList.toggle('is-empty', lv <= 0);
  }
  const men = svg.querySelector('.meniscus');
  if (men) men.setAttribute('height', lv > 0 ? 4 : 0);
}

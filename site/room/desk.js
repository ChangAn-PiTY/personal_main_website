import { play, enter, reverseLift } from './folio-motion.js';
import { clamp } from './stations.js';

const $ = (s) => document.querySelector(s);
// Original default L–n series from the portfolio's physics-lab example (mm).
const data = [20, 28.59, 37.17, 45.76, 54.34, 62.93, 71.51, 80.1, 88.68, 97.27];
const x = (n) => 56 + (n - 1) * 52;
const y = (L) => 272 - (L - 20) * 3;
const pad = (n) => String(n).padStart(2, '0');
function chart() {
  const axes = [20, 40, 60, 80, 100]
    .map(
      (v) =>
        '<path d="M56 ' +
        y(v) +
        'H524"/><text x="43" y="' +
        (y(v) + 5) +
        '" text-anchor="end">' +
        v +
        '</text>',
    )
    .join('');
  const points = data
    .map(
      (L, i) =>
        '<circle cx="' +
        x(i + 1) +
        '" cy="' +
        y(L) +
        '" r="4.6"/><text x="' +
        x(i + 1) +
        '" y="296" text-anchor="middle">' +
        (i + 1) +
        '</text>',
    )
    .join('');
  $('#curve').innerHTML =
    '<g class="axes">' +
    axes +
    '<path d="M56 32 V272 H524"/><text x="24" y="14">L / mm</text><text x="526" y="313">n</text></g>' +
    '<path class="fit" pathLength="1" d="M56 271.99L524 40.19"/><g class="points">' +
    points +
    '</g>' +
    '<g id="locator"><path d="M0 0 V265"/><circle r="13"/><circle r="6"/></g>';
}
export function deskController(journey, motion) {
  const tabs = [$('#labTab'), $('#designTab')],
    sheets = [$('#labFile'), $('#designFile')];
  const measure = $('#measure'),
    compare = $('#compare'),
    reveal = $('#reveal');
  const options = [...document.querySelectorAll('.artOptions button')];
  const project = $('#projects');
  chart();
  const probe = $('#locator');
  let active = 0;
  const { spring, advance } = motion.createSprings();
  const ratio = spring(50, 17, 0.87);
  let last = 0;
  function frame(t) {
    const moving = advance(clamp((t - last) / 1000, 0.001, 0.05));
    last = t;
    if (moving) motion.schedule(frame);
    return () => {
      const value = clamp(ratio.value, 0, 100);
      compare.style.setProperty('--split', value + '%');
      compare.style.setProperty('--visibility', Math.min(value, 100 - value) / 4);
    };
  }
  function save() {
    if (journey.key === 'projects')
      journey.remember({ desk: { active, n: measure.valueAsNumber, split: reveal.valueAsNumber } });
  }
  function read(animate = true) {
    const n = measure.valueAsNumber,
      L = data[n - 1],
      px = x(n),
      py = y(L);
    const value = L.toFixed(2);
    $('#sampleNo').textContent = pad(n);
    $('#reading').textContent = value;
    measure.setAttribute('aria-valuetext', '第 ' + n + ' 次，测量位置 ' + value + ' 毫米');
    probe.style.transform = 'translate(' + px + 'px,' + py + 'px)';
    probe.querySelector('path').setAttribute('d', 'M0 0 V' + (272 - py));
    if (animate) {
      play(
        probe.querySelector('circle'),
        [
          { opacity: 0.78, r: '7px' },
          { opacity: 0.23, r: '19px' },
          { opacity: 0.46, r: '13px' },
        ],
        360,
      );
      enter($('#reading'), 0, 4);
    }
  }
  function split(animate) {
    const value = reveal.valueAsNumber;
    reveal.setAttribute('aria-valuetext', '插画 ' + value + '%，侧影 ' + (100 - value) + '%');
    options.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.ratio) === value)));
    ratio.target = value;
    if (!animate) {
      ratio.value = value;
      ratio.v = 0;
    }
    motion.schedule(frame);
  }
  function display(i, initial = false) {
    const direction = i >= active ? 1 : -1;
    active = i;
    project.dataset.page = i ? 'design' : 'lab';
    tabs.forEach((tab, j) => {
      const on = i === j;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      sheets[j].hidden = !on;
    });
    const file = sheets[i];
    const delay = initial ? 135 : 0;
    enter(file.querySelector('.discipline'), direction * 18, 0, delay + 55);
    enter(file.querySelector('h3'), 0, 18, delay + 100);
    enter(file.querySelector('p'), 0, 12, delay + 148);
    enter(file.querySelector('a'), 0, 9, delay + 186);
    play(
      file.querySelector('.exhibit'),
      [
        {
          opacity: 0,
          transform:
            'perspective(1200px) translateY(25px) rotateY(' +
            direction * 15 +
            'deg) rotateZ(' +
            direction * 3 +
            'deg)',
        },
        { opacity: 1, transform: 'none' },
      ],
      580,
      delay,
    );
    if (i === 0) {
      play($('.fit'), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 760, delay + 160);
      Array.from(document.querySelectorAll('.points circle')).forEach((dot, n) => {
        play(
          dot,
          [{ opacity: 0, scale: '.25' }, { opacity: 1, scale: '1.32', offset: 0.62 }, { scale: '1' }],
          300,
          delay + 144 + n * 38,
        );
      });
      read(false);
    } else split(false);
    save();
  }
  measure.oninput = () => read();
  measure.onchange = save;
  reveal.oninput = () => split(false);
  reveal.onchange = save;
  for (const b of options)
    b.onclick = () => {
      reveal.value = b.dataset.ratio;
      split(true);
      save();
    };
  tabs.forEach((tab, i) => {
    tab.onclick = () => {
      if (active !== i) display(i);
    };
    tab.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - active;
      e.preventDefault();
      display(next);
      tabs[next].focus({ preventScroll: true });
    };
  });
  function show(state) {
    if (state.desk) {
      measure.value = state.desk.n;
      reveal.value = state.desk.split;
      active = state.desk.active === 1 ? 1 : 0;
    }
    display(active, true);
  }
  return { show };
}

// Lift the folder from the centre of the projected wooden desktop.
export function fileMotion(panel, deskPoint, opening) {
  if (!opening) {
    const back = reverseLift(panel);
    if (back) return back;
  }
  const [cx, cy] = deskPoint() || [innerWidth * 0.5, innerHeight * 0.62];
  const dx = cx - panel.offsetLeft - panel.offsetWidth / 2;
  const dy = cy - panel.offsetTop - panel.offsetHeight / 2;
  const folded =
    'perspective(1180px) translate3d(' +
    dx +
    'px,' +
    dy +
    'px,0) rotateX(52deg) rotateZ(-5deg) scale(.32)';
  const frames = [
    { opacity: 0, transform: folded },
    { opacity: 1, transform: 'none' },
  ];
  return play(
    panel,
    opening ? frames : frames.reverse(),
    opening ? 610 : 330,
    0,
    opening ? 'cubic-bezier(.16,.75,.24,1)' : 'cubic-bezier(.5,0,.55,1)',
  );
}

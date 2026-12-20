import { play } from './folio-motion.js';
const chapters = [
  {
    tab: '初见',
    title: '秋予长安',
    subtitle: '摄影 · 剪辑 · Vibe Coding',
    body: [
      '我在南京工业大学读新能源材料与器件。平时带着相机，从林荫道走到湖边，拍下那些容易错过的片刻。',
      '在校电视台，我做影像创作和编导。回到书桌前，我也会写些小工具，帮自己整理实验读数。',
    ],
    photo: 'works/landscape/DSC04306.webp',
    caption: '林荫道与秋叶',
    href: 'about.html',
    link: '了解完整经历',
  },
  {
    tab: '影像',
    title: '校园影像',
    subtitle: '校电视台 · 视频创作总导演',
    body: [
      '在校电视台影像创作与编导部，我负责制作白露等节气专题，也参与了运动会、开学典礼和迎新视频的拍摄与后期。',
      '三下乡时，我独立完成了一部约十分钟的微纪录片。从策划、编导到拍摄和剪辑，都由我来做。',
    ],
    photo: 'bilibili/miaozhai.webp',
    caption: '《听见 · 原生态苗寨》',
    href: 'works/index.html#editing',
    link: '看剪辑作品',
  },
  {
    tab: '校园',
    title: '在合唱团',
    subtitle: '男低声部 · 校园生活',
    body: [
      '我考过了钢琴十级，也在校合唱团唱男低声部。2026 年，我们在江苏省大学生艺术展演中获特等奖，晋级国赛。',
      '我也担任班长和学院辅导员助理，做日常沟通和年级事务协调，获得过优秀班委单项奖学金。',
    ],
    photo: 'featured/P049/wide.webp',
    caption: '金色树冠',
    href: 'about.html#honors',
    link: '查看校园经历',
  },
  {
    tab: '创作',
    title: '镜头之外',
    subtitle: '从实验记录到小工具',
    body: [
      '一列列实验读数，要画图、拟合，还要整理成报告。为了少做几次重复工作，我用 Vibe Coding 做了物理实验工作台。',
      '我还试过用几何形状重画人物侧影。插画和留白的两种处理，放在了同一张海报上。',
    ],
    photo: 'featured/P035/wide.webp',
    caption: '桥与天空',
    href: 'projects/index.html',
    link: '浏览项目仓库',
  },
];
const $ = (s) => document.querySelector(s);
const two = (i) => String(i + 1).padStart(2, '0');

function leaves(i) {
  const entry = chapters[i];
  const sheet = document.createElement('template');
  sheet.innerHTML = `
 <div class="leaf verso">
 <div class="journal-head"><span>秋予长安</span><i></i>个 人 手 记</div>
 <figure><img draggable="false" src="assets/${entry.photo}" alt="${entry.caption}"><figcaption>${entry.caption}</figcaption></figure>
 <div class="motto">平平淡淡，就是幸福的底色</div>
 </div>
 <div class="leaf recto">
 <span class="chapter">CHAPTER　${two(i)}</span><h3>${entry.title}</h3>
 <div class="subtitle">${entry.subtitle}</div>
 <div class="prose">${entry.body.map((s) => '<p>' + s + '</p>').join('')}</div>
 <a href="${entry.href}" target="_blank" rel="noopener">${entry.link}<span>↗</span></a>
 </div>`;
  return sheet.content;
}
export function createChapters(journey, motion) {
  const host = $('#about'),
    spread = $('#spread'),
    previous = $('#leafPrev'),
    next = $('#leafNext');
  const tabs = chapters.map((c, i) => {
    const tab = document.createElement('button');
    tab.textContent = c.tab;
    tab.setAttribute('aria-label', '第 ' + (i + 1) + ' 页，' + c.tab);
    tab.onclick = () => turn(i);
    $('.bookmarks').append(tab);
    return tab;
  });
  let at = 0,
    flip = null,
    drag = null,
    still = null;
  function stop() {
    flip?.remove();
    still?.remove();
    flip = still = drag = null;
  }
  function turn(i, initial = false) {
    if (!Number.isInteger(i) || i < 0 || i >= chapters.length || (!initial && at === i)) return;
    stop();
    const forward = i > at;
    const old = spread.children[forward ? 1 : 0],
      other = spread.children[forward ? 0 : 1];
    at = i;
    spread.replaceChildren(leaves(i));
    journey.remember({ chapter: at });
    tabs.forEach((tab, j) => {
      if (i === j) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    previous.disabled = i === 0;
    next.disabled = i === tabs.length - 1;
    $('#folioCounter').textContent = two(i) + '　/　' + two(tabs.length - 1);
    spread.scrollTop = 0;
    if (initial || motion.preference.matches || !old) return;
    if (document.documentElement.hasAttribute('data-compact')) {
      const direction = forward ? 1 : -1;
      // Single sheet in portrait. Keep the binding fixed while the next leaf settles.
      play(
        spread,
        [
          {
            opacity: 0.1,
            transform: 'translateX(' + direction * 14 + '%) rotateY(' + direction * 40 + 'deg)',
            transformOrigin: forward ? 'left' : 'right',
          },
          { opacity: 1, transform: 'none', transformOrigin: forward ? 'left' : 'right' },
        ],
        490,
      );
      return;
    }
    // A hinged, double-sided sheet. The outgoing half is replaced by the
    // incoming verso after the spine crosses 90 degrees.
    const underneath = (still = document.createElement('div'));
    underneath.className = 'stationary ' + (forward ? 'left' : 'right');
    underneath.inert = true;
    underneath.append(other);
    host.append(underneath);
    const page = (flip = document.createElement('div'));
    page.inert = true;
    page.setAttribute('aria-hidden', 'true');
    page.className = 'turning ' + (forward ? 'forward' : 'backward');
    const back = spread.children[forward ? 0 : 1].cloneNode(true);
    page.append(old, back);
    host.append(page);
    const direction = forward ? -1 : 1;
    const a = play(
      page,
      [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(' + direction * 180 + 'deg)' }],
      710,
      0,
      'cubic-bezier(.35,.03,.13,1)',
    );
    play(
      spread.children[forward ? 1 : 0],
      [{ filter: 'brightness(.76)' }, { filter: 'brightness(1)' }],
      635,
    );
    function finish() {
      if (flip === page) stop();
    }
    a.finished.then(finish, finish);
  }
  previous.onclick = () => turn(at - 1);
  next.onclick = () => turn(at + 1);
  spread.onpointerdown = (e) => {
    if (
      e.button !== 0 ||
      e.target.closest('a,button') ||
      (e.pointerType !== 'touch' && e.target.closest('.prose'))
    )
      return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    spread.setPointerCapture(e.pointerId);
  };
  spread.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag = null;
    if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.45)) turn(at - Math.sign(dx));
  };
  spread.onpointercancel = () => {
    drag = null;
  };
  function key(e) {
    const direction = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: chapters.length - 1 }[
      e.key
    ];
    if (direction === undefined) return;
    e.preventDefault();
    turn(direction);
    if (e.target.closest('.bookmarks') || e.target.disabled) tabs[at].focus({ preventScroll: true });
  }
  return { show: (state) => turn(state.chapter ?? at, true), hide: stop, key };
}

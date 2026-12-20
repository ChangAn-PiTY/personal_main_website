import { play, enter } from './folio-motion.js';
const $ = (s) => document.querySelector(s);
const offers = [...document.querySelectorAll('#services details')];
const names = offers.map((o) => o.querySelector('summary span').textContent);
const request = $('#inquire'),
  compose = $('#compose'),
  returnOffer = $('#returnOffer');
const feedback = $('.copy-result');
export function createCorrespondence(journey, acknowledge) {
  let selected = 0,
    stamp = 0,
    timer = 0;
  const buttons = [...document.querySelectorAll('.copy-action')];
  function choose(i, initial = false) {
    const old = offers.map((d) => d.getBoundingClientRect().top);
    selected = i;
    offers.forEach((d, n) => {
      d.open = n === i;
    });
    const name = names[i];
    $('#inquire span').textContent = name ? '咨询' + name : '联系我';
    journey.remember({ service: i });
    if (!initial) {
      // Reposition the remaining headings from their real on-screen ordinates.
      offers.forEach((d, n) => {
        const dy = old[n] - d.getBoundingClientRect().top;
        if (Math.abs(dy) > 1)
          play(
            d.querySelector('summary'),
            [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }],
            410,
          );
      });
      if (name) enter(offers[i].querySelector('dl'), 0, -8, 95);
      enter($('#inquire span'), 0, 6);
    }
  }
  offers.forEach((offer, i) => {
    offer.querySelector('summary').onclick = (e) => {
      e.preventDefault();
      choose(i === selected ? -1 : i);
    };
  });
  request.onclick = (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    journey.visit('contact', { context: { topic: selected, fromServices: true } });
  };
  returnOffer.onclick = () => {
    if (journey.state.fromServices) history.back();
  };
  function clear() {
    stamp++;
    clearTimeout(timer);
    for (const b of buttons) {
      b.classList.remove('done');
      b.removeAttribute('aria-busy');
    }
    feedback.textContent = '';
  }
  async function copy(b) {
    clear();
    const ticket = stamp;
    const node = document.getElementById(b.dataset.source),
      text = node.textContent.trim();
    b.setAttribute('aria-busy', 'true');
    try {
      await navigator.clipboard.writeText(text);
      if (ticket !== stamp) return;
      b.classList.add('done');
      feedback.textContent = (node.id === 'wechat' ? '微信号' : '邮箱地址') + '已复制';
      acknowledge();
      play(
        $('.postmark'),
        [
          { rotate: '7deg', scale: 1 },
          { rotate: '3deg', scale: 1.06, offset: 0.48 },
          { rotate: '7deg', scale: 1 },
        ],
        470,
      );
    } catch {
      if (ticket !== stamp) return;
      const sel = getSelection(),
        range = document.createRange();
      range.selectNodeContents(node);
      sel.removeAllRanges();
      sel.addRange(range);
      feedback.textContent =
        '已选中，按 ' + (/Mac/.test(navigator.platform) ? '⌘ + C' : 'Ctrl + C') + ' 手动复制';
    }
    b.removeAttribute('aria-busy');
    enter(feedback, 0, 5);
    timer = setTimeout(clear, 3300);
  }
  buttons.forEach((b) => (b.onclick = () => copy(b)));
  function show(kind, state) {
    clear();
    if (kind === 'services') {
      choose(state.service ?? selected, true);
      offers.forEach((d, i) => enter(d, 0, 14, 125 + i * 68));
      enter($('.tea-footer'), 0, 10, 350);
    } else {
      const name = names[state.topic];
      const context = name ? '合作咨询 · ' + name : '';
      returnOffer.hidden = !state.fromServices;
      $('#intent').textContent = context || '欢迎约拍、剪辑合作和影像实习机会。';
      const address = 'mailto:' + $('#email').textContent.trim();
      const body = name
        ? '你好，秋予长安！我想咨询' + name + '。\n\n合作目标：\n时间安排：\n已有素材：'
        : '你好，秋予长安！\n\n想聊的事情：\n时间安排：\n已有素材：';
      compose.href =
        address +
        '?subject=' +
        encodeURIComponent(context || '联系秋予长安') +
        '&body=' +
        encodeURIComponent(body);
      $('#email').href = name ? compose.href : address;
      enter($('.channels'), 0, 12, 220);
      enter($('.letter-footer'), 0, 11, 300);
      play(
        $('.postmark'),
        [
          { opacity: 0, scale: 1.5, rotate: '16deg' },
          { opacity: 1, scale: 0.94, rotate: '6deg', offset: 0.58 },
          { scale: 1, rotate: '7deg' },
        ],
        530,
        220,
      );
    }
  }
  return { show, hide: clear };
}

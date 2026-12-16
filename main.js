const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const header = document.querySelector('header');
const menu = document.querySelector('.menu'),
  nav = document.querySelector('nav');
const theme = document.querySelector('.appearance');
theme.onclick = () =>
  window.selectTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu.onclick = (event) => {
  toggleMenu(!nav.classList.contains('open'));
  if (!event.detail && nav.classList.contains('open')) nav.querySelector('a').focus();
};

document.addEventListener('focusin', (e) => {
  if (nav.classList.contains('open') && !e.target.closest('nav,.menu')) toggleMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});

// Draw a single opaque shape. Mirror one smooth quarter about both axes,
// swapping the axes when the liquid moves between rows.
function liquidMask(width, height, vertical, flow) {
  const length = vertical ? height : width;
  const half = (vertical ? width : height) / 2;
  const radius = Math.min(length / 2, half) * (1 - (vertical ? 0.68 : 0.03) * flow);
  const bow = vertical ? length * 0.125 * flow : 0;
  const rise = vertical ? Math.min(half, radius + length * 0.14 * flow) : radius;
  const edge = vertical ? Math.min(half * 0.055, 6) * flow : 0;
  const waist = edge + (vertical ? Math.min(length * 0.055, 5) : half * 0.28) * flow;
  const shoulder = bow + radius;
  const shape = [
    [0, half],
    [0, half * 0.62 + (edge + rise) * 0.38],
    [bow, half * 0.38 + (edge + rise) * 0.62],
    [bow, edge + rise],
    [bow, edge + rise * 0.448],
    [shoulder - radius * 0.552, edge],
    [shoulder, edge],
    [shoulder + (length / 2 - shoulder) * 0.44, edge],
    [length / 2 - (length / 2 - shoulder) * 0.48, waist],
    [length / 2, waist],
  ];
  const path = [];
  for (let side = 0; side < 4; side++) {
    const points = side % 2 ? [...shape].reverse() : shape;
    for (const [x, y] of points.slice(side ? 1 : 0)) {
      const u = side === 1 || side === 2 ? length - x : x;
      const v = side >= 2 ? 2 * half - y : y;
      path.push(vertical ? [v, u] : [u, v]);
    }
  }
  const coords = path.map(([x, y]) => x.toFixed(2) + ' ' + y.toFixed(2));
  return 'path("M' + coords.shift() + ' C' + coords.join(' ') + ' Z")';
}

function flowTo(bubble, from, to, previousMask) {
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  const vertical = Math.abs(dy) > Math.abs(dx);
  const distance = Math.max(Math.abs(dx), Math.abs(dy));
  const mix = (a, b, t) => a + (b - a) * t;
  const canShape = CSS.supports('clip-path', 'path("M0 0H1V1Z")');
  // The leading edge gets ahead of the centre, then the tail catches up.
  // Limit accumulated stretch if the destination changes mid-flight.
  const span = vertical ? from.h : from.w;
  const goal = vertical ? to.h : to.w;
  const room = distance - Math.abs(span - goal) / 2;
  const limit = vertical ? to.h * 0.58 - Math.max(0, from.h - to.h) * 0.6 : to.h * 1.45;
  const stretch = Math.max(0, Math.min(room * 0.46, limit));
  const frames = [0, 0.22, 0.5, 0.78, 1].map((t) => {
    const wave = 4 * t * (1 - t);
    const extra = wave * stretch;
    const w = mix(from.w, to.w, t) + (vertical ? 0 : extra);
    const h = mix(from.h, to.h, t) + (vertical ? extra : 0);
    const frame = {
      offset: t,
      left: mix(from.x, to.x, t) - (vertical ? 0 : extra / 2) + 'px',
      top: mix(from.y, to.y, t) - (vertical ? extra / 2 : 0) + 'px',
      width: w + 'px',
      height: h + 'px',
    };
    if (canShape) {
      const flow = wave * Math.min(1, distance / to.h);
      frame.borderRadius = '0px';
      frame.clipPath =
        t === 0 && previousMask.startsWith('path(')
          ? previousMask
          : liquidMask(w, h, vertical, flow);
    }
    return frame;
  });
  return bubble.animate(frames, {
    duration: Math.min(490, 365 + distance * 0.68),
    easing: 'cubic-bezier(.37,.02,.22,1)',
  });
}

// Indicators follow selection state only. Focus uses the standard focus ring.
function movingPill(group, selection) {
  const bubble = document.createElement('span');
  bubble.className = 'glider';
  bubble.setAttribute('aria-hidden', 'true');
  group.prepend(bubble);
  let target, flight;
  function sync(instant = false) {
    const next = group.querySelector(selection);
    if (next === target && !instant) return;
    const previous = target;
    target = next;
    if (!next) {
      group.classList.remove('tracking');
      return;
    }
    const parent = group.getBoundingClientRect();
    const rect = bubble.getBoundingClientRect();
    const from = {
      x: rect.left - parent.left + group.scrollLeft,
      y: rect.top - parent.top + group.scrollTop,
      w: rect.width,
      h: rect.height,
    };
    const to = { x: next.offsetLeft, y: next.offsetTop, w: next.offsetWidth, h: next.offsetHeight };
    const mask = flight?.playState === 'running' ? getComputedStyle(bubble).clipPath : 'none';
    flight?.cancel();
    group.classList.add('tracking');
    Object.assign(bubble.style, {
      left: to.x + 'px',
      top: to.y + 'px',
      width: to.w + 'px',
      height: to.h + 'px',
    });
    if (instant || reduced.matches || !to.w || !bubble.animate) return;
    if (!previous || !from.w) {
      flight = bubble.animate([{ transform: 'scale(.84,.94)' }, { transform: 'none' }], {
        duration: 300,
        easing: 'cubic-bezier(.22,.72,.2,1)',
      });
      return;
    }
    flight = flowTo(bubble, from, to, mask);
  }
  new MutationObserver(() => sync()).observe(group, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-pressed', 'aria-current'],
  });
  const size = new ResizeObserver(() => sync(true));
  size.observe(group);
  for (const item of group.querySelectorAll('button,a')) size.observe(item);
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node.nodeType === 1) size.observe(node);
      for (const node of record.removedNodes) if (node.nodeType === 1) size.unobserve(node);
    }
    sync(true);
  }).observe(group, { childList: true });
  sync(true);
}
for (const group of document.querySelectorAll('.filters, .scenarios')) {
  movingPill(group, 'button[aria-pressed="true"]');
}
movingPill(nav, 'a[aria-current="location"]');

// Build the section index from menu anchors, without a hardcoded list of IDs.
let sections = [],
  current = null,
  locked = false,
  idleTimer,
  scrollFrame;
function indexSections() {
  sections = Array.from(nav.querySelectorAll('a[href^="#"]'), (link) => ({
    link,
    section: document.getElementById(decodeURIComponent(link.hash.slice(1))),
  })).filter((entry) => entry.section);
  scheduleUpdate();
}
function selectSection(link) {
  if (current === link) return;
  current?.removeAttribute('aria-current');
  current = link;
  current?.setAttribute('aria-current', 'location');
}
function updateHeader() {
  scrollFrame = 0;
  header.classList.toggle('scrolled', scrollY > 3);
  if (locked) return;
  const line = header.offsetHeight + Math.min(145, innerHeight * 0.2);
  let active = null,
    nearest = -Infinity;
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  for (const { section, link } of sections) {
    const rect = section.getBoundingClientRect();
    if (rect.height && rect.top > nearest && (rect.top <= line || atEnd)) {
      active = link;
      nearest = rect.top;
    }
  }
  selectSection(active);
}
function scheduleUpdate() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateHeader);
}
function unlock() {
  clearTimeout(idleTimer);
  locked = false;
  scheduleUpdate();
}
// Keep a direct jump highlighted even when the scroll passes other sections.
document.addEventListener('click', (event) => {
  if (nav.classList.contains('open') && !menu.contains(event.target)) toggleMenu(false);
  const anchor = event.target.closest('a[href^="#"]');
  if (
    !anchor ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const destination = document.getElementById(decodeURIComponent(anchor.hash.slice(1)));
  if (!destination) return;
  const item = sections.find((entry) => entry.section === destination);
  if (item) selectSection(item.link);
  else if (destination === document.body) selectSection(null);
  else return;
  locked = true;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(unlock, 300);
});
window.addEventListener(
  'scroll',
  () => {
    if (locked) {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(unlock, 145);
    }
    scheduleUpdate();
  },
  { passive: true },
);
for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
  window.addEventListener(
    type,
    () => {
      if (locked) unlock();
    },
    { passive: true },
  );
}
window.addEventListener('resize', scheduleUpdate);
matchMedia('(max-width:780px)').addEventListener('change', () => toggleMenu(false));
window.addEventListener('pageshow', scheduleUpdate);
new ResizeObserver(scheduleUpdate).observe(document.querySelector('main'));
const indexObserver = new MutationObserver(indexSections);
indexObserver.observe(nav, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['href'],
});
indexObserver.observe(document.querySelector('main'), { childList: true });
indexSections();

const services = document.querySelectorAll('.service-title');
services.forEach((button) =>
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-expanded') === 'true') return;
    services.forEach((other) => {
      const active = other === button;
      other.setAttribute('aria-expanded', String(active));
      other.setAttribute('aria-disabled', String(active));
      document
        .getElementById(other.getAttribute('aria-controls'))
        .toggleAttribute('inert', !active);
    });
  }),
);
const tabs = document.querySelectorAll('[data-filter]'),
  cards = document.querySelectorAll('.project');
const gallery = document.querySelector('.gallery');
let pending;
tabs.forEach(
  (tab) =>
    (tab.onclick = () => {
      if (tab.getAttribute('aria-pressed') === 'true') return;
      clearTimeout(pending);
      tabs.forEach((t) => t.setAttribute('aria-pressed', String(t === tab)));
      gallery.classList.remove('enter');
      gallery.classList.add('changing');
      pending = setTimeout(
        () => {
          let count = 0;
          cards.forEach((card) => {
            card.hidden = tab.dataset.filter !== 'all' && card.dataset.type !== tab.dataset.filter;
            if (!card.hidden) count++;
          });
          document.querySelector('.count').textContent = count;
          gallery.classList.remove('changing');
          gallery.classList.add('enter');
        },
        reduced.matches ? 0 : 155,
      );
    }),
);
document.querySelectorAll('.copy').forEach((copy) => {
  const label = copy.querySelector('span'),
    status = copy.querySelector('output');
  let timer;
  copy.onclick = async () => {
    clearTimeout(timer);
    let success = false;
    try {
      await navigator.clipboard.writeText(label.textContent);
      success = true;
    } catch {
      const selection = window.getSelection(),
        range = document.createRange();
      range.selectNodeContents(label);
      selection.removeAllRanges();
      selection.addRange(range);
      try {
        success = document.execCommand('copy');
      } catch {}
      if (success) selection.removeAllRanges();
    }
    if (!success) {
      copy.classList.remove('done');
      status.textContent = 'Выделено. Скопируйте вручную.';
      return;
    }
    status.textContent = 'Скопировано';
    copy.classList.add('done');
    timer = setTimeout(() => {
      copy.classList.remove('done');
      status.textContent = '';
    }, 1750);
  };
});
if (!reduced.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.add('appear');
        observer.unobserve(target);
      });
    },
    { rootMargin: '0px 0px 32px' },
  );
  document
    .querySelectorAll('.project,.info h2,.steps li,.contact>div')
    .forEach((node) => observer.observe(node));
}

// The demo runs entirely in the browser. A single timer drives the visible conversation.
function setupDemo() {
  const examples = [
    {
      title: 'Фотостудия',
      lines: [
        'Можно снять студию завтра на час?',
        'Да, зал с большими окнами свободен в 12:00 и 16:00. Когда вам удобно?',
        'Давайте в 16:00. А фон есть?',
        'Белый фон уже включён в цену. Зал за вами с 16:00 до 17:00.',
      ],
      result: 'Бронь в календаре студии',
    },
    {
      title: 'Цветочная лавка',
      lines: [
        'Есть тюльпаны до 4 000 ₽?',
        'Да, 15 розовых за 3 200 ₽ или 19 белых за 3 900 ₽. Какие добавить в корзину?',
        'Розовые, пожалуйста. И открытку.',
        'Готово! Открытка в подарок. Текст можно указать при оформлении.',
      ],
      result: 'Букет в корзине · 3 200 ₽',
    },
    {
      title: 'Мебель на заказ',
      lines: [
        'Хочу шкаф в прихожую. Сколько стоит?',
        'Уточните ширину ниши. Какие двери хотите, распашные или раздвижные?',
        'Два метра. Раздвижные с зеркалом.',
        'Заявку передал мастеру. Сегодня до 18:00 он пришлёт расчёт в этот чат.',
      ],
      result: 'Заявка создана в CRM',
    },
  ];
  const demo = document.querySelector('.demo');
  const choices = document.querySelectorAll('.scenarios button');
  const chat = demo.querySelector('.dialogue');
  const status = demo.querySelector('.outcome span');
  const playback = demo.querySelector('.playback');
  const replay = demo.querySelector('.replay');
  const dots = document.createElement('div');
  dots.className = 'line typing';
  dots.setAttribute('aria-hidden', 'true');
  dots.append(...Array.from({ length: 3 }, () => document.createElement('i')));
  let example,
    index,
    timer,
    paused,
    visible = false;
  // Overlay the three transcripts to reserve enough room even after a resize.
  for (const item of examples) {
    const script = document.createElement('div');
    script.className = 'script';
    script.setAttribute('aria-hidden', 'true');
    item.rows = item.lines.map((text, i) => {
      const row = document.createElement('div');
      row.className = i % 2 ? 'line' : 'line client';
      const speaker = document.createElement('span');
      speaker.className = 'visually-hidden';
      speaker.textContent = i % 2 ? 'Агент. ' : 'Клиент. ';
      row.append(speaker, text);
      script.append(row);
      return row;
    });
    item.script = script;
    chat.append(script);
  }
  function message() {
    example.rows[index++].classList.add('sent');
  }
  function advance() {
    if (dots.isConnected) {
      dots.remove();
      message();
    } else if (index % 2 === 1) {
      example.rows[index].append(dots);
    } else {
      message();
    }
    update();
  }
  function update() {
    clearTimeout(timer);
    const finished = index === example.lines.length;
    const playing = !finished && !paused && visible && !document.hidden;
    demo.classList.toggle('playing', playing);
    demo.classList.toggle('paused', paused);
    demo.classList.toggle('finished', finished);
    if (finished && document.activeElement === playback) replay.focus({ preventScroll: true });
    playback.title = paused ? 'Продолжить диалог' : 'Пауза';
    playback.setAttribute('aria-label', playback.title);
    const label = finished
      ? example.result
      : paused
        ? 'Диалог на паузе'
        : dots.isConnected
          ? 'Агент печатает…'
          : 'Диалог с клиентом';
    if (status.textContent !== label) status.textContent = label;
    if (playing)
      timer = setTimeout(
        advance,
        dots.isConnected ? 1140 : index === 1 ? 620 : index === 2 ? 2320 : 1150,
      );
  }
  function start(next) {
    dots.remove();
    example?.script.setAttribute('aria-hidden', 'true');
    example = next;
    paused = false;
    index = 0;
    demo.querySelector('h3').textContent = example.title;
    example.rows.forEach((row) => row.classList.remove('sent'));
    example.script.removeAttribute('aria-hidden');
    do {
      message();
    } while (reduced.matches && index < example.lines.length);
    update();
  }
  choices.forEach((choice, i) => {
    choice.onclick = () => {
      if (example === examples[i]) return;
      choices.forEach((b) => b.setAttribute('aria-pressed', String(b === choice)));
      start(examples[i]);
    };
  });
  playback.onclick = () => {
    paused = !paused;
    update();
  };
  replay.onclick = () => start(example);
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', () => start(example));
  start(examples[0]);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.35;
        update();
      },
      { threshold: 0.35 },
    ).observe(demo);
  } else {
    visible = true;
    update();
  }
}
setupDemo();

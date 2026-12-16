const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const header = document.querySelector('header');
const main = document.querySelector('main');

// Moscow time (UTC+3). Recheck on return from sleep and at the year boundary.
const copyright = document.querySelector('.copyright');
let yearTimer;
function updateYear() {
  clearTimeout(yearTimer);
  if (document.hidden) return;
  const now = Date.now() + 3 * 60 * 60 * 1000;
  const year = new Date(now).getUTCFullYear();
  const label = '© ' + year;
  if (copyright.textContent !== label) copyright.textContent = label;
  // Delays above the browser's signed 32-bit limit would fire immediately.
  yearTimer = setTimeout(updateYear, Math.min(Date.UTC(year + 1, 0, 1) - now, 2_000_000_000));
}
document.addEventListener('visibilitychange', updateYear);
updateYear();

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

// Let the leading edge pull ahead, then let the trailing edge catch up.
// Only the highlight changes shape. Labels stay on their original baseline.
function glide(bubble, from, to) {
  const dx = to.x - from.x + (to.width - from.width) / 2;
  const dy = to.y - from.y + (to.height - from.height) / 2;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const distance = Math.hypot(dx, dy);
  // A fast second click can select the item we're already passing over.
  // Settle in place instead of starting a second stretch.
  if (distance < 18) {
    return [
      bubble.animate(
        [
          { ...pillFrame(from), scale: from.scale },
          { ...pillFrame(to), scale: 1 },
        ],
        { duration: 180, easing: 'ease-out' },
      ),
    ];
  }

  // Vary each gesture once. No frame-to-frame noise or random target offsets.
  const tempo = 0.95 + Math.random() * 0.1;
  const weight = 0.86 + Math.random() * 0.28;
  const strength = Math.min(1, distance / (vertical ? 50 : 80)) * weight;
  const overshoot = Math.min(vertical ? 2.1 : 3.4, distance * 0.033) * weight;
  const travel =
    tempo * (vertical ? Math.min(285, 218 + distance * 0.6) : Math.min(330, 240 + distance * 0.45));
  const settle = (vertical ? 270 : 300) * tempo;
  const duration = travel + settle;
  const fraction = overshoot / distance;
  // Match acceleration on both sides of the turn, even for long jumps.
  const turn = (1 - 0.28) * (travel / settle) * Math.sqrt(fraction);
  const end = pillFrame(to);
  const peak = {
    ...end,
    translate: `${to.x + dx * fraction}px ${to.y + dy * fraction}px`,
    offset: travel / duration,
    easing: `cubic-bezier(${turn},0,.42,1)`,
  };
  const move = bubble.animate(
    [{ ...pillFrame(from), easing: 'cubic-bezier(.33,0,.28,1)' }, peak, end],
    { duration },
  );
  // Keep the cross-axis motion small on wide, vertically stacked buttons.
  const stretch = vertical ? [0.966, 1.12] : [1.12, 0.935];
  const compress = vertical ? [1.016, 0.925] : [0.93, 1.06];
  const scale = (axes) => axes.map((value) => 1 + (value - 1) * strength).join(' ');
  const resize = bubble.animate(
    [
      { scale: from.scale, easing: 'cubic-bezier(.34,0,.37,1)' },
      {
        scale: scale(stretch),
        offset: (travel * 0.42) / duration,
        easing: 'cubic-bezier(.36,0,.42,1)',
      },
      {
        scale: scale(compress),
        offset: (travel + 0.08 * settle) / duration,
        easing: 'cubic-bezier(.28,0,.38,1)',
      },
      { scale: 1 },
    ],
    { duration },
  );
  return [move, resize];
}

function pillFrame({ x, y, width, height }) {
  return { translate: `${x}px ${y}px`, width: width + 'px', height: height + 'px' };
}

// A hover can cross several rows before a single tab animation would finish.
// Keep position and velocity between targets instead of restarting the easing.
function rowFollower(bubble) {
  let y = 0, goal = 0, velocity = 0, stretch = 0;
  let frame = 0, lastFrame = 0, lastChange = 0, rate = 24;
  function update(now) {
    const elapsed = Math.min(50, Math.max(0, now - lastFrame));
    lastFrame = now;
    // Small integration steps keep the response stable across refresh rates.
    const steps = Math.ceil(elapsed / 2);
    for (let i = 0; i < steps; i++) {
      const dt = elapsed / steps / 1000;
      velocity += ((goal - y) * rate - 1.5 * velocity) * rate * dt;
      y += velocity * dt;
    }
    const extension = Math.min(1, Math.abs(velocity) / (rate * 18));
    stretch += (extension - stretch) * (1 - Math.exp(-elapsed / 42));
    if (Math.abs(y - goal) < 0.03 && Math.abs(velocity) < 1 && stretch < 0.005) {
      y = goal;
      velocity = stretch = frame = 0;
    } else {
      frame = requestAnimationFrame(update);
    }
    bubble.style.translate = '0px ' + y + 'px';
    bubble.style.transform = stretch ? `scale(${1 - stretch * 0.035}, ${1 + stretch * 0.12})` : '';
  }
  return (top, instant) => {
    const now = performance.now();
    if (instant) {
      cancelAnimationFrame(frame);
      frame = velocity = stretch = 0;
      goal = y = top;
      lastChange = now;
      bubble.style.transform = '';
      return;
    }
    const rows = Math.max(1, Math.abs(top - goal) / bubble.offsetHeight);
    const msPerRow = (now - lastChange) / rows;
    const speed = Math.max(0, 1 - msPerRow / 190);
    rate = 24 + 166 * speed * speed;
    lastChange = now;
    goal = top;
    if (!frame) {
      lastFrame = now;
      frame = requestAnimationFrame(update);
    }
  };
}

function createGlider(group, follower) {
  const bubble = document.createElement('span');
  bubble.className = 'glider';
  bubble.setAttribute('aria-hidden', 'true');
  group.prepend(bubble);
  const follow = follower?.(bubble);
  let target;
  let animations = [];
  return function move(next, instant = false) {
    if (next === target && !instant) return;
    const animate = next && !instant && !reduced.matches && bubble.animate;
    if (follow) {
      const snap = !target || !animate;
      follow(next?.offsetTop ?? 0, snap);
      if (!snap) {
        target = next;
        return;
      }
    }
    // Sample the current position before interrupting an earlier click.
    let from;
    if (target && animate) {
      const style = getComputedStyle(bubble);
      const [x, y = 0] = style.translate.split(' ').map(parseFloat);
      from = {
        x,
        y,
        width: parseFloat(style.width),
        height: parseFloat(style.height),
        scale: style.scale,
      };
    }
    for (const animation of animations) animation.cancel();
    animations = [];
    target = next;
    group.classList.toggle('tracking', !!next);
    if (!next) return;
    const to = {
      x: next.offsetLeft,
      y: next.offsetTop,
      width: next.offsetWidth,
      height: next.offsetHeight,
    };
    Object.assign(bubble.style, pillFrame(to));
    if (!animate) return;
    if (from) {
      animations = glide(bubble, from, to);
    } else {
      // Open at the selected label when there is no previous target.
      animations = [
        bubble.animate(
          [
            { scale: 0, easing: 'cubic-bezier(.25,.04,.24,1)' },
            { scale: '1.055 1.035', offset: 0.54, easing: 'cubic-bezier(.17,0,.42,1)' },
            { scale: 1 },
          ],
          { duration: 490 },
        ),
      ];
    }
  };
}

function movingPill(group, selection) {
  const move = createGlider(group);
  const sync = (instant = false) => move(group.querySelector(selection), instant);
  reduced.addEventListener('change', () => sync(true));
  const size = new ResizeObserver(() => sync(true));
  size.observe(group);
  for (const item of group.querySelectorAll('button,a')) size.observe(item);
  new MutationObserver((records) => {
    let changedItems = false;
    for (const record of records) {
      if (record.type !== 'childList' || record.target !== group) continue;
      changedItems = true;
      for (const node of record.addedNodes) if (node.nodeType === 1) size.observe(node);
      for (const node of record.removedNodes) if (node.nodeType === 1) size.unobserve(node);
    }
    sync(changedItems);
  }).observe(group, {
    subtree: true,
    childList: true,
    attributeFilter: ['aria-pressed', 'aria-current'],
  });
}
for (const group of document.querySelectorAll('.segments, .scenarios')) {
  movingPill(group, 'button[aria-pressed="true"]');
}
movingPill(nav, 'a[aria-current="location"]');

// Build the section index from menu anchors, without a hardcoded list of IDs.
let sections = [],
  current = null,
  locked = false,
  idleTimer,
  scrollFrame,
  boundary,
  pageEnd;
const layout = new ResizeObserver(invalidateLayout);
function invalidateLayout() {
  boundary = undefined;
  scheduleUpdate();
}
function indexSections() {
  sections = Array.from(nav.querySelectorAll('a[href^="#"]'), (link) => ({
    link,
    section: document.getElementById(decodeURIComponent(link.hash.slice(1))),
  })).filter((entry) => entry.section);
  layout.disconnect();
  layout.observe(document.body);
  layout.observe(header);
  for (const child of main.children) layout.observe(child);
  invalidateLayout();
}
function selectSection(link) {
  if (current === link) return;
  current?.removeAttribute('aria-current');
  current = link;
  current?.setAttribute('aria-current', 'location');
}
function updateHeader() {
  scrollFrame = 0;
  const y = scrollY;
  header.classList.toggle('scrolled', y > 3);
  if (locked) return;
  // Section positions are stable while scrolling. Measure only after layout changes.
  if (boundary === undefined) {
    boundary = header.offsetHeight + Math.min(145, innerHeight * 0.2);
    pageEnd = document.documentElement.scrollHeight - innerHeight - 2;
    for (const item of sections) {
      const rect = item.section.getBoundingClientRect();
      item.top = rect.height ? rect.top + y : -Infinity;
    }
  }
  const line = y >= pageEnd ? Infinity : y + boundary;
  let active = null;
  for (const item of sections) {
    if (item.top <= line && item.top > (active?.top ?? -Infinity)) active = item;
  }
  selectSection(active?.link ?? null);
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
window.addEventListener('resize', invalidateLayout);
matchMedia('(max-width:780px)').addEventListener('change', () => toggleMenu(false));
window.addEventListener('pageshow', invalidateLayout);
const indexObserver = new MutationObserver(indexSections);
indexObserver.observe(nav, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['href'],
});
indexObserver.observe(main, { childList: true });
indexSections();

const services = document.querySelectorAll('.service-title');
services.forEach((button) =>
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-expanded') === 'true') return;
    services.forEach((other) => {
      const active = other === button;
      if (!active && other.getAttribute('aria-expanded') === 'false') return;
      other.setAttribute('aria-expanded', String(active));
      other.setAttribute('aria-disabled', String(active));
      document
        .getElementById(other.getAttribute('aria-controls'))
        .toggleAttribute('inert', !active);
    });
  }),
);

// Give the portrait and fonts the first request window. Then let the browser
// look ahead with native lazy loading, without running a callback per card.
function preparePreviews() {
  for (const img of document.querySelectorAll('.image img[data-src]')) {
    img.src = img.dataset.src;
    img.removeAttribute('data-src');
  }
}
if (document.readyState === 'complete') preparePreviews();
else window.addEventListener('load', preparePreviews, { once: true });

const tabs = document.querySelectorAll('[data-filter]'),
  cards = document.querySelectorAll('.project');
const gallery = document.querySelector('.gallery');
const projectCount = document.querySelector('.count');
let pending;
tabs.forEach(
  (tab) =>
    (tab.onclick = () => {
      if (tab.getAttribute('aria-pressed') === 'true') return;
      clearTimeout(pending);
      tabs.forEach((t) => t.setAttribute('aria-pressed', String(t === tab)));
      gallery.classList.add('changing');
      pending = setTimeout(
        () => {
          let count = 0;
          cards.forEach((card) => {
            card.hidden = tab.dataset.filter !== 'all' && card.dataset.type !== tab.dataset.filter;
            if (!card.hidden) count++;
          });
          projectCount.textContent = count;
          gallery.classList.remove('changing');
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
      timer = setTimeout(
        () => {
          status.textContent = '';
        },
        reduced.matches ? 0 : 230,
      );
    }, 1750);
  };
});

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
  const title = demo.querySelector('h3');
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
    title.textContent = example.title;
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

// Interactive examples share only local, in-memory sample data.
function setupShowcase() {
  const root = document.querySelector('.showcase');
  const find = (selector) => root.querySelector(selector);
  const buttons = (selector) => [...root.querySelectorAll(selector)];
  const switcher = find('.demo-switch');
  const modes = buttons('.demo-switch button');
  const stage = find('.demo-stage');
  const spring = getComputedStyle(root).getPropertyValue('--spring').trim();
  const currency = new Intl.NumberFormat('ru-RU');
  const money = (amount) => currency.format(amount * 1000) + ' ₽';
  const mark = (items, selected) => {
    for (const item of items) item.setAttribute('aria-pressed', String(item === selected));
  };
  const reveal = (el) => {
    if (!reduced.matches && el.animate) {
      el.animate(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 420, easing: spring },
      );
    }
  };
  let active = find('#bot-panel');
  const heights = new WeakMap();
  function fit(el, before, timing = { duration: 520, easing: spring }) {
    heights.get(el)?.cancel();
    const after = el.getBoundingClientRect().height;
    if (reduced.matches || !el.animate || !before || Math.abs(before - after) < 0.5) return;
    heights.set(
      el,
      el.animate([{ height: before + 'px' }, { height: after + 'px' }], timing),
    );
  }
  function show(id, jump = false) {
    const panel = document.getElementById(id);
    if (panel === active) return;
    closeManager();
    const choice = modes.find((button) => button.getAttribute('aria-controls') === id);
    mark(modes, choice);
    const oldHeight = stage.getBoundingClientRect().height;
    active.hidden = true;
    active = panel;
    panel.hidden = false;
    if (id === 'app-panel') showReport();
    fit(stage, oldHeight);
    reveal(panel);
    if (jump) {
      choice.focus({ preventScroll: true });
      if (switcher.getBoundingClientRect().top < header.offsetHeight) switcher.scrollIntoView();
    }
  }
  for (const button of modes) button.onclick = () => show(button.getAttribute('aria-controls'));
  for (const link of buttons('[data-open]'))
    link.onclick = () => {
      if (link.dataset.open === 'app-panel') {
        month = 2;
        week = 3;
      }
      show(link.dataset.open, true);
    };

  const board = find('.board');
  const lanes = buttons('.lane');
  const manager = find('.manager');
  const highlight = createGlider(manager, rowFollower);
  const toggle = find('.manager-toggle');
  const value = find('#manager-value');
  const options = find('#manager-options');
  const owners = buttons('#manager-options button');
  const next = find('.next-deal');
  const info = find('.deal-info');
  const stages = ['Заявки', 'Расчёт', 'Заказы'];
  let deals = [],
    selected;
  function addDeal(client, product, amount, step, owner) {
    const card = document.createElement('button');
    card.className = 'deal';
    card.innerHTML = '<b></b><span></span><em></em>';
    card.children[0].textContent = product;
    card.children[1].textContent = client;
    card.children[2].textContent = money(amount);
    const deal = { client, product, amount, step, owner, card };
    deals.push(deal);
    card.onclick = () => selectDeal(deal);
    lanes[step].append(card);
    return deal;
  }
  function selectDeal(deal) {
    selected = deal;
    for (const item of deals) {
      const { card, step, product, client, amount } = item;
      card.setAttribute('aria-pressed', String(item === deal));
      card.setAttribute('aria-label', [client, product, money(amount), stages[step]].join(', '));
    }
    closeManager();
    value.textContent = owners[deal.owner].textContent;
    const task = ['Уточнить размеры', 'Отправить расчёт', 'Передать в производство'][deal.step];
    info.innerHTML = '<b></b><span></span>';
    info.firstChild.textContent = deal.client + ' · ' + deal.product;
    info.lastChild.textContent = deal.owner
      ? value.textContent + ' · ' + task
      : 'Назначьте менеджера · ' + task;
    next.textContent = ['В расчёт', 'В заказы', 'В заявки'][deal.step];
    const orders = deals.filter((d) => d.step === 2);
    find('.order-total').textContent =
      'Заказы: ' + orders.length + ' · ' + money(orders.reduce((n, d) => n + d.amount, 0));
  }
  // Capture the rendered rectangles, including a lift or an unfinished landing.
  // Cards stay in creation order in deals, independent of their column.
  function arrangeBoard(change) {
    const height = board.getBoundingClientRect().height;
    const positions = deals.map((item) => item.card.getBoundingClientRect());
    for (const item of deals) item.motion?.cancel();
    change();
    fit(board, height, { duration: 360, easing: 'cubic-bezier(.32,0,.24,1)' });
    if (!height || reduced.matches || !board.animate) return;
    const ends = deals.map((item) => item.card.getBoundingClientRect());
    deals.forEach((item, i) => {
      const from = positions[i], to = ends[i];
      if (!from || !to.width || !to.height) return;
      const dx = from.x - to.x + (from.width - to.width) / 2;
      const dy = from.y - to.y + (from.height - to.height) / 2;
      const distance = Math.hypot(dx, dy);
      const lift = from.width / to.width;
      if (distance < 0.5 && Math.abs(lift - 1) < 0.001) return;
      const stretch = Math.min(distance / 120, 1) * 0.028;
      const axis = (a, b) => Math.abs(dx) > Math.abs(dy) ? a + ' ' + b : b + ' ' + a;
      item.motion = item.card.animate(
        [
          { translate: dx + 'px ' + dy + 'px', scale: lift + ' ' + from.height / to.height, easing: spring },
          { scale: axis(1 + stretch, 1 - stretch / 2), offset: 0.29, easing: 'ease-in-out' },
          { scale: axis(0.984, 1.009), offset: 0.59, easing: 'ease-out' },
          { translate: '0px 0px', scale: 1 },
        ],
        { duration: 520 },
      );
    });
  }
  function moveDeal(deal, step) {
    const focused = deal.card === document.activeElement;
    arrangeBoard(() => {
      deal.card.classList.remove('dragging');
      deal.card.style.translate = '';
      if (deal.step !== step) lanes[step].append(deal.card);
      deal.step = step;
      selectDeal(deal);
    });
    if (focused) deal.card.focus({ preventScroll: true });
  }
  next.onclick = () => moveDeal(selected, (selected.step + 1) % 3);
  function closeManager() {
    if (options.inert) return;
    toggle.setAttribute('aria-expanded', 'false');
    options.inert = true;
    highlight(null);
  }
  function openManager() {
    // Keep the rows in place during collapse. Rebuild the visible set on opening.
    owners.forEach((button, index) => (button.hidden = index === selected.owner));
    options.inert = false;
    manager.style.setProperty('--open-height', toggle.offsetHeight + options.offsetHeight + 'px');
    toggle.setAttribute('aria-expanded', 'true');
    highlight(toggle);
  }
  function previewManager(event) {
    if (options.inert || event.pointerType === 'touch') return;
    const row = event.target.closest('button');
    if (row) highlight(row);
  }
  manager.onpointerover = previewManager;
  manager.addEventListener('focusin', previewManager);
  manager.onpointerleave = () => {
    if (!options.inert) highlight(toggle);
  };
  new ResizeObserver(() => {
    if (!options.inert) highlight(manager.querySelector('button:hover, button:focus-visible') || toggle, true);
  }).observe(toggle);
  toggle.onclick = () => (options.inert ? openManager() : closeManager());
  owners.forEach((button, index) => {
    button.onclick = () => {
      selected.owner = index;
      toggle.focus({ preventScroll: true });
      selectDeal(selected);
      reveal(value);
    };
  });
  manager.onkeydown = (event) => {
    const key = event.key;
    if (key === 'Escape' && !options.inert) {
      toggle.focus({ preventScroll: true });
      closeManager();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    if (options.inert) openManager();
    const items = owners.filter((button) => !button.hidden);
    const index = items.indexOf(event.target);
    const last = items.length - 1;
    let target = key === 'ArrowUp' ? index - 1 : index + 1;
    if (key === 'Home' || target > last) target = 0;
    if (key === 'End' || target < 0) target = last;
    items[target].focus();
  };
  function dismissManager(event) {
    if (!options.inert && !manager.contains(event.target)) closeManager();
  }
  document.addEventListener('click', dismissManager);
  document.addEventListener('focusin', dismissManager);

  // Pointer capture keeps a drag continuous across the gaps between lanes.
  let drag;
  board.onpointerdown = (e) => {
    const deal = deals.find((item) => item.card.contains(e.target));
    if (!deal || !e.isPrimary || e.button !== 0) return;
    const card = deal.card;
    card.setPointerCapture(e.pointerId);
    drag = { deal, x: e.clientX, y: e.clientY, id: e.pointerId, start: card.getBoundingClientRect() };
  };
  board.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const { card } = drag.deal;
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.moving = true;
      drag.deal.motion?.cancel();
      const base = card.getBoundingClientRect();
      drag.x += base.x - drag.start.x + (base.width - drag.start.width) / 2;
      drag.y += base.y - drag.start.y + (base.height - drag.start.height) / 2;
      card.classList.add('dragging');
    }
    const lane = document.elementFromPoint(e.clientX, e.clientY)?.closest('.lane');
    if (drag.lane !== lane) {
      drag.lane?.classList.remove('over');
      drag.lane = lane;
      lane?.classList.add('over');
    }
    card.style.translate = (e.clientX - drag.x) + 'px ' + (e.clientY - drag.y) + 'px';
  };
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { deal, moving, lane } = drag;
    drag = null;
    if (!moving) return;
    lane?.classList.remove('over');
    const step = e.type === 'pointerup' && lanes.includes(lane) ? lanes.indexOf(lane) : deal.step;
    moveDeal(deal, step);
  }
  board.onpointerup = board.onpointercancel = board.onlostpointercapture = endDrag;

  const steps = buttons('.flow li');
  const run = find('.run-flow');
  const status = find('.flow-status');
  let lead, timer, progress;
  function setProgress(n) {
    progress = n;
    steps.forEach((item, i) => {
      item.classList.toggle('done', i < n);
      item.classList.toggle('running', i === n && n >= 0);
    });
    const done = n === steps.length;
    run.disabled = n >= 0 && !done;
    run.textContent = done ? 'Открыть CRM' : n < 0 ? 'Отправить заявку' : 'Выполняется…';
    status.textContent = done ? 'Готово' : n < 0 ? 'Демо' : n + 1 + ' из ' + steps.length;
  }
  function resetFlow() {
    clearTimeout(timer);
    setProgress(-1);
  }
  function advance(n) {
    if (n === 2 && !lead) {
      lead = addDeal('Олег', 'Гардероб', 120, 0, 0);
      selectDeal(lead);
    }
    if (n === 3) {
      if (!lead.owner) lead.owner = 1;
      if (selected === lead) selectDeal(lead);
    }
    setProgress(n);
    if (n === steps.length) return;
    if (reduced.matches) advance(n + 1);
    else timer = setTimeout(() => advance(n + 1), 740);
  }
  run.onclick = () => {
    if (progress === steps.length) {
      selectDeal(lead);
      show('crm-panel', true);
    } else advance(0);
  };
  find('.reset-flow').onclick = () => {
    resetFlow();
    if (lead) {
      lead.card.remove();
      deals = deals.filter((item) => item !== lead);
      if (selected === lead) selectDeal(deals[0]);
      else selectDeal(selected);
      lead = null;
    }
  };
  function resetCRM() {
    resetFlow();
    lead = null;
    deals.forEach((item) => item.card.remove());
    deals = [];
    const first = addDeal('Анна', 'Шкаф', 84, 0, 0);
    addDeal('Иван', 'Стол', 46, 1, 2);
    addDeal('Вера', 'Кухня', 210, 2, 3);
    selectDeal(first);
  }
  find('.reset-crm').onclick = () => arrangeBoard(resetCRM);

  const periods = buttons('.months button');
  const chart = find('.chart');
  const list = find('.order-lines');
  const revenue = find('.revenue');
  const ranges = ['1–7', '8–14', '15–21', '22–31'];
  const names = ['октябрь', 'ноябрь', 'декабрь'];
  const products = ['Шкаф', 'Тумба', 'Кухня', 'Стол', 'Стеллаж', 'Комод', 'Кресло', 'Диван'];
  const history = [
    [[62, 37], [165], [74, 58], [30, 95]],
    [[118], [36, 44], [92, 76], [170, 54]],
    [[47, 59], [156], [41, 27], []],
  ];
  let month = 2,
    week = 3;
  const bars = ranges.map((_, i) => {
    const bar = document.createElement('button');
    bar.innerHTML = '<b></b><i></i><span></span>';
    bar.onclick = () => {
      week = i;
      showReport();
    };
    chart.append(bar);
    return bar;
  });
  function showReport() {
    const weeks = history[month].map((values, i) =>
      values.map((amount, j) => ({
        product: products[(i * 2 + j + month) % products.length],
        amount,
      })),
    );
    if (month === 2) weeks[3] = deals.filter((d) => d.step === 2);
    const totals = weeks.map((orders) => orders.reduce((sum, d) => sum + d.amount, 0));
    const max = Math.max(...totals);
    mark(periods, periods[month]);
    mark(bars, bars[week]);
    revenue.innerHTML = '<b></b><span></span>';
    revenue.firstChild.textContent = money(totals.reduce((a, b) => a + b, 0));
    revenue.lastChild.textContent = 'За ' + names[month] + ' · график в тыс. ₽';
    bars.forEach((bar, i) => {
      const range = month === 1 && i === 3 ? '22–30' : ranges[i];
      bar.firstChild.textContent = totals[i];
      bar.lastChild.textContent = range;
      bar.children[1].style.height = (totals[i] / max) * 106 + 'px';
      bar.setAttribute('aria-label', range + ' · ' + money(totals[i]));
    });
    const previousHeight = list.offsetHeight;
    list.replaceChildren();
    for (const order of weeks[week]) {
      const line = document.createElement('div');
      line.innerHTML = '<span></span><b></b>';
      line.firstChild.textContent = order.client
        ? order.client + ' · ' + order.product
        : order.product;
      line.lastChild.textContent = money(order.amount);
      list.append(line);
    }
    if (!weeks[week].length) list.textContent = 'За эти дни заказов нет';
    if (previousHeight) fit(list, previousHeight);
    reveal(list);
  }
  periods.forEach(
    (button, i) =>
      (button.onclick = () => {
        month = i;
        showReport();
      }),
  );
  resetCRM();
  switcher.hidden = false;
}
setupShowcase();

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

function movingPill(group, selection) {
  const bubble = document.createElement('span');
  bubble.className = 'glider';
  bubble.setAttribute('aria-hidden', 'true');
  group.prepend(bubble);
  let target;
  let animations = [];
  function sync(instant = false) {
    const next = group.querySelector(selection);
    if (next === target && !instant) return;
    const animate = next && !instant && !reduced.matches && bubble.animate;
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
      // From the hero there is no previous tab. Open at the selected label.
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
  }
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
for (const group of document.querySelectorAll('.filters, .scenarios')) {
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
// Leave the first row to native loading. Fetch later previews as they approach
// the viewport, including after filtering or jumping directly to the gallery.
function loadPreview(img) {
  img.src = img.dataset.src;
  img.removeAttribute('data-src');
}
const previews = document.querySelectorAll('.image img[data-src]');
if ('IntersectionObserver' in window) {
  const loader = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        loader.unobserve(target);
        loadPreview(target);
      }
    },
    { rootMargin: '360px 0px' },
  );
  for (const img of previews) loader.observe(img);
} else {
  for (const img of previews) loadPreview(img);
}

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
    .querySelectorAll(
      '.project, .info > h2, .service, .agent-intro, .demo, .agent > .primary, .steps li, .contact > div',
    )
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

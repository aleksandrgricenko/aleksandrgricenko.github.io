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

// Both indicators follow selection state only. Focus uses the standard focus ring.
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
    const from = bubble.getBoundingClientRect();
    const w = next.offsetWidth,
      h = next.offsetHeight;
    const left = next.offsetLeft,
      top = next.offsetTop;
    flight?.cancel();
    group.classList.add('tracking');
    function frame(x, y, width, height) {
      return { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' };
    }
    const end = frame(left, top, w, h);
    Object.assign(bubble.style, end);
    if (instant || reduced.matches || !w || !bubble.animate) return;
    if (!previous) {
      flight = bubble.animate([frame(left + w * 0.2, top + h * 0.14, w * 0.6, h * 0.72), end], {
        duration: 310,
        easing: 'cubic-bezier(.22,.72,.2,1)',
      });
      return;
    }
    const startX = from.left - parent.left,
      startY = from.top - parent.top;
    const midWidth = Math.min(from.width, w) * 0.72,
      midHeight = h * 0.79;
    const midX = (startX + from.width / 2 + left + w / 2) / 2 - midWidth / 2;
    const midY = (startY + from.height / 2 + top + h / 2) / 2 - midHeight / 2;
    flight = bubble.animate(
      [
        frame(startX, startY, from.width, from.height),
        { ...frame(midX, midY, midWidth, midHeight), offset: 0.48 },
        end,
      ],
      { duration: 440, easing: 'cubic-bezier(.32,.07,.13,1)' },
    );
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
movingPill(document.querySelector('.filters'), 'button[aria-pressed="true"]');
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
      document.getElementById(other.getAttribute('aria-controls')).toggleAttribute('inert', !active);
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

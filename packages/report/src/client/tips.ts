// Part of the report's browser script (client.ts): the hover box of every "i" and tip.
// It runs in the script's one scope, after the parts before it (client.ts lists the order). Plain JavaScript
// in a string: no backticks.

export const TIPS_JS = String.raw`
  // --- the hover box: every [data-tip] (and every old title=, turned into one) shows its text in one
  // floating box, never cut by a scrolling table. Mouse, keyboard focus and touch all open it.
  const tipBox = document.createElement('div');
  tipBox.className = 'tipbox';
  tipBox.setAttribute('role', 'tooltip');
  tipBox.hidden = true;
  document.body.appendChild(tipBox);
  let tipFor = null;
  const tipTarget = (node) => {
    const el = node && node.closest ? node.closest('[data-tip],[data-tip-html],[data-tip-lazy],[title]') : null;
    if (el && el.hasAttribute('title')) {
      if (el.getAttribute('title')) el.dataset.tip = el.getAttribute('title');
      el.removeAttribute('title');
    }
    return el && (el.dataset.tip || el.dataset.tipHtml || (el.dataset.tipLazy && lazyTips.has(el.dataset.tipLazy))) ? el : null;
  };
  const showTip = (el) => {
    tipFor = el;
    // an open dialog sits above the page: the box goes inside it to show on top
    const host = el.closest('dialog') || document.body;
    if (tipBox.parentNode !== host) host.appendChild(tipBox);
    tipBox.scrollTop = 0;
    // a card built by this page (every name in it escaped where it was built), else plain text
    const html = el.dataset.tipHtml || (el.dataset.tipLazy ? lazyTips.get(el.dataset.tipLazy)() : '');
    if (html) { tipBox.innerHTML = html; tipBox.classList.add('rich'); }
    else { tipBox.textContent = el.dataset.tip; tipBox.classList.remove('rich'); }
    tipBox.hidden = false;
    tipBox.style.left = '0px';
    tipBox.style.top = '0px';
    // where (0, 0) landed: a transformed parent moves "fixed" boxes
    const origin = tipBox.getBoundingClientRect();
    const r = el.getBoundingClientRect(), b = origin;
    let left, top;
    if (tipBox.classList.contains('rich')) {
      // a card: past the cell holding its button (so it never covers the buttons of the rows around),
      // right of it, else left; level with the button; always on screen
      const cell = (el.closest('td, th') || el).getBoundingClientRect();
      left = cell.right + 12 + b.width <= innerWidth - 8 ? cell.right + 12 : Math.max(8, cell.left - 12 - b.width);
      top = Math.max(8, Math.min(r.top + r.height / 2 - 28, innerHeight - b.height - 8));
    } else {
      left = Math.min(Math.max(8, r.left + r.width / 2 - b.width / 2), innerWidth - b.width - 8);
      const above = r.top - b.height - 8;
      top = Math.max(8, Math.min(above >= 8 ? above : r.bottom + 8, innerHeight - b.height - 8));
    }
    tipBox.style.left = (left - origin.left) + 'px';
    tipBox.style.top = (top - origin.top) + 'px';
  };
  let hideTimer = 0;
  const hideTip = () => { clearTimeout(hideTimer); tipFor = null; tipBox.hidden = true; };
  // a card waits a moment before going: the mouse can travel into it, scroll it and read it all
  const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hideTip, tipBox.classList.contains('rich') ? 350 : 0); };
  const onTip = (e) => {
    if (tipBox.contains(e.target)) { clearTimeout(hideTimer); return; }
    const el = tipTarget(e.target);
    if (el && el !== tipFor) { clearTimeout(hideTimer); showTip(el); }
    else if (el && el === tipFor) clearTimeout(hideTimer);
    else if (!el && tipFor) hideSoon();
  };
  document.addEventListener('mouseover', onTip);
  document.addEventListener('focusin', onTip);
  document.addEventListener('focusout', (e) => { if (!tipBox.contains(e.relatedTarget)) hideSoon(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
  // scrolling the page closes it; scrolling inside the card does not
  addEventListener('scroll', (e) => { if (!tipBox.contains(e.target) && e.target !== tipBox) hideTip(); }, true);

`

// The chat widget: opens/closes the panel, switches tabs, sends messages and
// turns the reply objects from chatbot.js into DOM. All dynamic text is set
// with textContent, so user input is never injected as HTML.

import { answer, FAQS, chatStatusLabel, HOME, QUICK_TIP } from './chatbot.js';

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function textNode(parent, text) {
  const node = document.createTextNode(String(text));
  parent.appendChild(node);
  return node;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  open: false,
  tab: 'home',
  replySeq: 0,
  replyCodes: new Map(), // reply id -> code tokens (for "Open in checker")
};

const TABS = ['home', 'messages', 'help'];

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

function addUserMessage(text) {
  const msg = el('div');
  msg.className = 'chat-msg chat-msg-user';
  const bubble = el('div');
  bubble.className = 'chat-bubble';
  bubble.textContent = text;
  msg.appendChild(bubble);
  const list = document.getElementById('chat-messages-list');
  list.appendChild(msg);
  scrollMessages();
}

function chipButton(followUp) {
  const btn = el('button');
  btn.type = 'button';
  btn.className = 'chat-chip';
  btn.dataset.chatChip = 'faq';
  btn.dataset.faqId = followUp.id;
  btn.textContent = followUp.label;
  return btn;
}

function addFollowUps(bubble, followUps) {
  for (const f of followUps || []) {
    const btn = chipButton(f);
    btn.addEventListener('click', () => sendMessage(f.label, { faqId: f.id }));
    bubble.appendChild(btn);
  }
}

/** A small one-line card per checked entry. */
function renderChatCard(entry) {
  const article = el('article');
  article.className = 'chat-card';
  article.classList.add(`is-${entry.status === 'valid' ? 'valid' : entry.status === 'invalid' ? 'invalid' : 'other'}`);

  const top = el('div');
  top.className = 'chat-card-top';
  const status = el('span');
  status.className = 'chat-status';
  status.textContent = chatStatusLabel(entry);
  const kind = el('span');
  kind.className = 'chat-kind';
  if (entry.kind === 'cin') kind.textContent = 'CIN';
  else if (entry.kind === 'llpin') kind.textContent = 'LLPIN';
  else if (entry.otherType) kind.textContent = String(entry.otherType).toUpperCase();
  top.appendChild(status);
  top.appendChild(kind);
  if (entry.code) {
    const code = el('code');
    code.className = 'chat-code';
    code.textContent = entry.code;
    top.appendChild(code);
  }
  article.appendChild(top);

  if (entry.summary) {
    const p = el('p');
    p.className = 'chat-reading';
    p.textContent = entry.summary;
    article.appendChild(p);
  }

  if (entry.fields.length > 0) {
    const dl = el('dl');
    dl.className = 'chat-facts';
    for (const f of entry.fields) {
      const dt = el('dt');
      dt.textContent = f.label;
      const dd = el('dd');
      dd.textContent = f.value;
      dl.appendChild(dt);
      dl.appendChild(dd);
    }
    article.appendChild(dl);
  } else if (entry.errors.length > 0) {
    const ul = el('ul');
    ul.className = 'chat-errors';
    for (const e of entry.errors) {
      const li = el('li');
      if (e.title && entry.kind !== 'other') {
        const t = el('span');
        t.className = 'chat-err-title';
        t.textContent = `${e.title}: `;
        li.appendChild(t);
      }
      textNode(li, e.message);
      ul.appendChild(li);
    }
    article.appendChild(ul);
  }

  if (entry.notes.length > 0) {
    const ul = el('ul');
    ul.className = 'chat-notes';
    for (const n of entry.notes) {
      const li = el('li');
      textNode(li, n);
      ul.appendChild(li);
    }
    article.appendChild(ul);
  }

  if (entry.suggestion) {
    const sug = el('div');
    sug.className = 'chat-suggestion';
    const span = el('span');
    span.textContent = 'Did you mean ';
    const code = el('code');
    code.textContent = entry.suggestion;
    const btn = el('button');
    btn.type = 'button';
    btn.className = 'btn btn-soft btn-sm';
    btn.dataset.chatFix = entry.suggestion;
    btn.textContent = 'Use this';
    sug.appendChild(span);
    sug.appendChild(code);
    sug.appendChild(btn);
    article.appendChild(sug);
  }

  return article;
}

function renderBot(reply, id) {
  const msg = el('div');
  msg.className = 'chat-msg chat-msg-bot';
  const bubble = el('div');
  bubble.className = 'chat-bubble';

  if (reply.intent === 'faq') {
    if (reply.title) {
      const h = el('p');
      h.className = 'chat-faq-title';
      h.textContent = reply.title;
      bubble.appendChild(h);
    }
    for (const p of reply.paragraphs || []) {
      const n = el('p');
      n.className = 'chat-paragraph';
      n.textContent = p;
      bubble.appendChild(n);
    }
    if (reply.bullets && reply.bullets.length > 0) {
      const ul = el('ul');
      ul.className = 'chat-bullets';
      for (const b of reply.bullets) {
        const li = el('li');
        li.textContent = b.replace(/^•\s*/, '');
        ul.appendChild(li);
      }
      bubble.appendChild(ul);
    }
    if (reply.link) {
      const a = el('a');
      a.href = reply.link.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'chat-link';
      a.textContent = reply.link.label;
      bubble.appendChild(a);
    }
  } else if (reply.intent === 'code') {
    if (reply.lead) {
      const n = el('p');
      n.className = 'chat-paragraph';
      n.textContent = reply.lead;
      bubble.appendChild(n);
    }
    for (const entry of reply.entries) bubble.appendChild(renderChatCard(entry));
    if (reply.codes && reply.codes.length > 0) {
      const footer = el('div');
      footer.className = 'chat-reply-footer';
      const openBtn = el('button');
      openBtn.type = 'button';
      openBtn.className = 'btn btn-soft btn-sm';
      openBtn.dataset.chatOpen = id;
      openBtn.textContent = 'Open in checker';
      footer.appendChild(openBtn);
      addFollowUps(footer, reply.followUps);
      bubble.appendChild(footer);
    }
  } else {
    for (const p of reply.paragraphs || []) {
      const n = el('p');
      n.className = 'chat-paragraph';
      n.textContent = p;
      bubble.appendChild(n);
    }
  }

  // For code replies the follow-up chips are already in the reply footer;
  // simple replies only get them here.
  if (reply.intent !== 'code') {
    for (const f of reply.followUps || []) {
      const btn = chipButton(f);
      btn.addEventListener('click', () => sendMessage(f.label, { faqId: f.id }));
      bubble.appendChild(btn);
    }
  }

  msg.appendChild(bubble);
  return msg;
}

function addBotMessage(reply) {
  const list = document.getElementById('chat-messages-list');
  const id = `reply-${state.replySeq}`;
  state.replySeq += 1;
  if (reply.intent === 'code' && Array.isArray(reply.codes)) {
    state.replyCodes.set(id, reply.codes);
  }
  list.appendChild(renderBot(reply, id));
  scrollMessages();
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

function sendMessage(text, opts = {}) {
  const value = String(text ?? '').trim();
  if (!value) return;
  if (opts.faqId) {
    // Chips pass the question label plus the forced faq id.
    const faq = FAQS.find((f) => f.id === opts.faqId);
    if (faq && value !== faq.question) value = faq.question;
  }
  addUserMessage(value);
  const reply = answer(value, opts);
  addBotMessage(reply);
  switchTab('messages');
  const input = document.getElementById('chat-input');
  input.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Open / close
// ---------------------------------------------------------------------------

const panel = document.getElementById('chat-panel');
const widget = document.getElementById('chat-widget');
const launcher = document.getElementById('chat-launcher');

function isMobileChat() {
  return window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
}

function setBodyScrollLocked(locked) {
  document.body.classList.toggle('chat-open', locked);
}

function syncViewport() {
  if (!panel) return;
  if (!isMobileChat() || !state.open) {
    panel.style.bottom = '';
    return;
  }
  const vv = window.visualViewport;
  if (!vv) return;
  const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  panel.style.bottom = offset > 0 ? `${offset}px` : '';
}

function updateLauncher() {
  launcher.setAttribute('aria-expanded', String(state.open));
  launcher.setAttribute('aria-label', state.open ? 'Close the checker assistant' : 'Open the checker assistant');
}

function openChat() {
  if (state.open) return;
  state.open = true;
  widget.classList.add('is-open');
  panel.hidden = false;
  const scrim = document.getElementById('chat-scrim');
  if (scrim) scrim.hidden = false;
  requestAnimationFrame(() => panel.classList.add('is-open'));
  updateLauncher();
  if (isMobileChat()) setBodyScrollLocked(true);
  switchTab(state.tab || 'home');
  syncViewport();
  if (!isMobileChat()) {
    document.getElementById('chat-input').focus();
  } else {
    // Keep focus on close control; focusing the textarea would pop the keyboard
    // immediately on open. The user can tap the composer when ready.
    document.getElementById('chat-close').focus({ preventScroll: true });
  }
}

function closeChat(options = {}) {
  if (!state.open) return;
  state.open = false;
  widget.classList.remove('is-open');
  panel.classList.remove('is-open');
  setBodyScrollLocked(false);
  panel.style.bottom = '';
  const finish = () => {
    panel.hidden = true;
    const scrim = document.getElementById('chat-scrim');
    if (scrim) scrim.hidden = true;
    panel.style.transform = '';
    if (options.focus !== false) launcher.focus({ preventScroll: true });
  };
  // Match the panel's close transition (desktop ~140ms, mobile 260ms).
  window.setTimeout(finish, isMobileChat() ? 280 : 180);
  updateLauncher();
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

function switchTab(tab) {
  if (!TABS.includes(tab)) return;
  state.tab = tab;
  for (const t of TABS) {
    const btn = document.getElementById('chat-tab-' + t);
    if (!btn) continue;
    const active = t === tab;
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
    btn.classList.toggle('is-active', active);
    const panelEl = document.getElementById('chat-' + t);
    if (panelEl) panelEl.hidden = !active;
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function openInChecker(codes) {
  const input = document.getElementById('input');
  input.value = (codes || []).join('\n');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  closeChat({ focus: false });
  const target = document.getElementById('checker');
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  input.focus({ preventScroll: true });
}

function setChatInputText(value) {
  const input = document.getElementById('input');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus({ preventScroll: true });
}

function scrollMessages() {
  const list = document.getElementById('chat-messages-list');
  if (!list) return;
  list.scrollTop = list.scrollHeight;
}

// ---------------------------------------------------------------------------
// Init: populate the Help tab from FAQS
// ---------------------------------------------------------------------------

function initHelpList() {
  const helpList = document.getElementById('chat-help-list');
  if (!helpList) return;
  for (const faq of FAQS) {
    const btn = el('button');
    btn.type = 'button';
    btn.className = 'chat-faq';
    btn.dataset.faqId = faq.id;
    btn.textContent = faq.question;
    btn.addEventListener('click', () => sendMessage(faq.question, { faqId: faq.id }));
    helpList.appendChild(btn);
  }
}

function init() {
  if (!panel || !widget || !launcher || !document.getElementById('chat-messages-list')) return;
  switchTab('home');

  // Home tab is static in index.html; the quick tip and intro come from the
  // chatbot module so there is one source of truth.
  const homeIntro = document.getElementById('chat-home-intro');
  if (homeIntro && HOME.intro) homeIntro.textContent = HOME.intro;
  const homeTipTitle = document.getElementById('chat-tip-title');
  if (homeTipTitle) homeTipTitle.textContent = QUICK_TIP.title;
  const homeTipText = document.getElementById('chat-tip-text');
  if (homeTipText) homeTipText.textContent = QUICK_TIP.text;
  const homeActions = document.getElementById('chat-home-actions');
  if (homeActions) {
    homeActions.innerHTML = '';
    for (const action of HOME.actions) {
      const btn = el('button');
      btn.type = 'button';
      btn.className = 'chat-action';
      btn.dataset.chatAction = action.id;
      const label = el('span');
      label.className = 'chat-action-label';
      label.textContent = action.label;
      const hint = el('span');
      hint.className = 'chat-action-hint';
      hint.textContent = action.hint;
      btn.appendChild(label);
      btn.appendChild(hint);
      homeActions.appendChild(btn);
    }
  }

  initHelpList();

  // Tabs: roving tabindex + arrow keys.
  const tabsList = document.querySelector('.chat-tabs');
  if (tabsList) {
    tabsList.addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      let next = TABS.indexOf(state.tab);
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (next + 1) % TABS.length;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (next - 1 + TABS.length) % TABS.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = TABS.length - 1;
      switchTab(TABS[next]);
    });
    // --- NEW: click each tab to switch ---
    const tabBtns = document.querySelectorAll('.chat-tab');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('id').replace('chat-tab-', '');
        if (TABS.includes(id)) switchTab(id);
      });
    });
  }

  // Launcher toggles.
  launcher.addEventListener('click', () => {
    if (state.open) closeChat();
    else openChat();
  });

  const closeBtn = document.getElementById('chat-close');
  if (closeBtn) closeBtn.addEventListener('click', closeChat);

  // Scrim covers the page on mobile; clicking it closes the chat.
  const scrim = document.getElementById('chat-scrim');
  if (scrim) scrim.addEventListener('click', () => closeChat());

  // Mobile drawer: drag the handle/header down to dismiss, drag up to keep open.
  const handle = document.getElementById('chat-drawer-handle');
  const dragTargets = [handle, document.querySelector('.chat-head')].filter(Boolean);
  if (dragTargets.length > 0) {
    let startY = 0;
    let deltaY = 0;
    let dragging = false;

    const onMove = (event) => {
      if (!dragging) return;
      const y = event.touches ? event.touches[0].clientY : event.clientY;
      deltaY = Math.max(0, y - startY);
      panel.style.transition = 'none';
      panel.style.transform = `translateY(${deltaY}px)`;
    };

    const onEnd = () => {
      if (!dragging) return;
      dragging = false;
      panel.style.transition = '';
      const shouldClose = deltaY > 120;
      panel.style.transform = '';
      if (shouldClose) closeChat();
      deltaY = 0;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    const onStart = (event) => {
      if (!isMobileChat() || !state.open) return;
      // Don't hijack clicks on the close button.
      if (event.target.closest && event.target.closest('#chat-close')) return;
      dragging = true;
      startY = event.touches ? event.touches[0].clientY : event.clientY;
      deltaY = 0;
      const target = event.currentTarget;
      if (event.pointerId !== undefined && target && target.setPointerCapture) {
        try { target.setPointerCapture(event.pointerId); } catch (_) { /* noop */ }
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    };

    for (const target of dragTargets) target.addEventListener('pointerdown', onStart);
  }

  // Keep the mobile drawer above the on-screen keyboard.
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewport);
    window.visualViewport.addEventListener('scroll', syncViewport);
  }
  window.addEventListener('resize', () => {
    if (!state.open) return;
    if (!isMobileChat()) {
      setBodyScrollLocked(false);
      panel.style.bottom = '';
    } else {
      setBodyScrollLocked(true);
      syncViewport();
    }
  });

  // Esc closes.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.open) closeChat();
  });

  // Message form.
  const form = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  if (form && chatInput) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      sendMessage(chatInput.value);
      chatInput.value = '';
      chatInput.style.height = 'auto';
      chatInput.focus({ preventScroll: true });
    });
    chatInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    chatInput.addEventListener('input', () => {
      chatInput.style.height = 'auto';
      chatInput.style.height = `${Math.min(chatInput.scrollHeight, 120)}px`;
    });
  }

  // Delegated clicks for cards, chips, help list and the home actions.
  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-chat-action]');
    if (action) {
      const id = action.dataset.chatAction;
      if (id === 'check') {
        switchTab('messages');
        const input = document.getElementById('chat-input');
        if (input) input.focus({ preventScroll: true });
      } else if (id === 'faq') {
        switchTab('help');
      }
      return;
    }
    const openBtn = event.target.closest('[data-chat-open]');
    if (openBtn) {
      const id = openBtn.dataset.chatOpen;
      const codes = state.replyCodes.get(id);
      if (codes && codes.length > 0) openInChecker(codes);
      return;
    }
    const fixBtn = event.target.closest('[data-chat-fix]');
    if (fixBtn) {
      const value = fixBtn.dataset.chatFix;
      if (value) setChatInputText(value);
      return;
    }
    const chip = event.target.closest('[data-chat-chip]');
    if (chip) {
      const faq = FAQS.find((f) => f.id === chip.dataset.faqId);
      if (faq) sendMessage(faq.label, { faqId: faq.id });
      return;
    }
    const faqBtn = event.target.closest('[data-faq-id]');
    if (faqBtn) {
      const faq = FAQS.find((f) => f.id === faqBtn.dataset.faqId);
      if (faq) sendMessage(faq.question, { faqId: faq.id });
    }
  });
}

init();

// Light / dark theme toggle.
//
// The saved choice lives in localStorage under STORAGE_KEY. A tiny inline
// script in index.html reads the same key before first paint, so a reload
// never flashes the light theme; this module only handles the button.

const STORAGE_KEY = 'filesure-cin-theme';
const root = document.documentElement;
const button = document.getElementById('theme-toggle');
const themeColor = document.querySelector('meta[name="theme-color"]');

function isDark() {
  return root.dataset.theme === 'dark';
}

function syncButton() {
  const dark = isDark();
  if (!button) return;
  button.setAttribute('aria-pressed', String(dark));
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  button.setAttribute('aria-label', label);
  button.title = label;
  if (themeColor) themeColor.setAttribute('content', dark ? '#0d1218' : '#ffffff');
}

function apply(theme) {
  if (theme === 'dark') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  syncButton();
}

function save(theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private browsing or blocked storage: the toggle still works for this visit.
  }
}

function init() {
  apply(isDark() ? 'dark' : 'light');
  if (!button) return;

  button.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    apply(next);
    save(next);
  });

  // Keep two open tabs of the checker in step.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    apply(event.newValue === 'dark' ? 'dark' : 'light');
  });
}

init();

const THEME_STORAGE_KEY = 'amanung_siswan_theme';

function getSavedTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch (error) {
    console.error('Could not read the saved theme preference.', error);
    return 'dark';
  }
}

document.documentElement.dataset.theme = getSavedTheme();

function getThemeToggleMarkup() {
  const isLight = document.documentElement.dataset.theme === 'light';
  return `
    <button type="button" class="theme-toggle" onclick="toggleTheme()" aria-label="Switch to ${isLight ? 'dark' : 'light'} mode">
      <i class="fa-solid ${isLight ? 'fa-moon' : 'fa-sun'}" aria-hidden="true"></i>
      <span>${isLight ? 'Dark mode' : 'Light mode'}</span>
    </button>
  `;
}

window.toggleTheme = function() {
  const nextTheme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = nextTheme;

  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch (error) {
    console.error('Could not save the theme preference.', error);
  }

  if (typeof window.renderScreen === 'function') window.renderScreen();
};

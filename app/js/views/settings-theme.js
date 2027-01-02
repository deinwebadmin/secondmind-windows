/* secondmind – views/settings-theme.js
   Theme setzen (applyTheme). */

export function applyTheme(theme) {
  const el = document.documentElement;
  if (theme === 'auto') el.removeAttribute('data-theme');
  else el.setAttribute('data-theme', theme);
}

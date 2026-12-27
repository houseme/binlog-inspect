const root = document.documentElement;
const menu = document.querySelector('#menu');
const navigation = document.querySelector('#navigation');
const language = document.querySelector('#language');
const languages = document.querySelector('#languages');
const theme = document.querySelector('#theme');

function preference(key, value) {
  try {
    const name = 'binlog-inspect.' + key;
    if (value === undefined) return localStorage.getItem(name);
    localStorage.setItem(name, value);
  } catch {
    // Language and theme controls still work if storage is unavailable.
  }
}

function setLanguage(lang) {
  root.lang = lang;
  const chinese = lang === 'zh-CN';
  for (const el of document.querySelectorAll('[data-zh], [data-zh-label]')) {
    const field = el.hasAttribute('data-zh-label') ? 'ariaLabel' : el.tagName === 'META' ? 'content' : 'textContent';
    el.dataset.en ??= el[field];
    el[field] = chinese ? (el.dataset.zhLabel ?? el.dataset.zh) : el.dataset.en;
  }
  for (const el of document.querySelectorAll('.guide')) {
    el.href = el.href.replace(/USAGE\.(en|zh-CN)\.md/, 'USAGE.' + lang + '.md');
  }
  for (const option of languages.children) {
    option.setAttribute('aria-pressed', option.lang === lang);
  }
}

function setTheme(dark) {
  root.classList.toggle('dark', dark);
  theme.setAttribute('aria-pressed', dark);
}

if (preference('language') === 'zh-CN') setLanguage('zh-CN');
setTheme(preference('theme') === 'dark');

theme.addEventListener('click', () => {
  const dark = !root.classList.contains('dark');
  setTheme(dark);
  preference('theme', dark ? 'dark' : 'light');
});

function showMenu(open) {
  menu.setAttribute('aria-expanded', open);
  navigation.classList.toggle('open', open);
}

function showLanguages(open) {
  language.setAttribute('aria-expanded', open);
  languages.hidden = !open;
}

menu.addEventListener('click', () => {
  const open = !navigation.classList.contains('open');
  showMenu(open);
  if (open) navigation.querySelector('a').focus();
});
language.addEventListener('click', () => showLanguages(languages.hidden));
languages.addEventListener('click', event => {
  const option = event.target.closest('button');
  if (!option) return;
  setLanguage(option.lang);
  preference('language', option.lang);
  showLanguages(false);
  language.focus();
});
document.addEventListener('click', event => {
  if (!event.target.closest('.language')) showLanguages(false);
  if (!menu.contains(event.target)) showMenu(false);
});
document.addEventListener('focusin', event => {
  if (!event.target.closest('.language')) showLanguages(false);
  if (!navigation.contains(event.target) && event.target !== menu) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!languages.hidden) language.focus();
  if (navigation.classList.contains('open')) menu.focus();
  showLanguages(false);
  showMenu(false);
});

// Highlight the CLI's literal output without reserializing it or changing whitespace.
const output = document.querySelector('#output');
const command = document.querySelector('#demo-command');
const formats = document.querySelectorAll('[data-format]');
const tokens = /(?<time>^\d{10})|(?<event>\b(?:gtid|query|table_map|write_rows|update_rows|xid)\b)|(?<server>server=\d+)|(?<position>pos=\d+)|(?<field>"[^"]*"(?=:))|(?<value>"[^"]*")|(?<number>\b(?:\d+|null)\b)/gm;

for (const pre of output.querySelectorAll('pre')) {
  const source = pre.textContent;
  const result = document.createDocumentFragment();
  let last = 0;
  for (const match of source.matchAll(tokens)) {
    const token = document.createElement('span');
    token.className = Object.keys(match.groups).find(key => match.groups[key] !== undefined);
    token.textContent = match[0];
    result.append(source.slice(last, match.index));
    // Break the summary into groups while preserving the underlying JSON.
    if (pre.id === 'stats' && /^"(bytes_total|by_type|by_table|errors)"$/.test(match[0])) {
      result.append(document.createElement('br'));
    }
    result.append(token);
    last = match.index + match[0].length;
  }
  result.append(source.slice(last));
  pre.replaceChildren(result);
}

for (const button of formats) {
  button.addEventListener('click', () => {
    const mode = button.dataset.format;
    for (const option of formats) {
      option.setAttribute('aria-pressed', option === button);
      document.getElementById(option.dataset.format).hidden = option !== button;
    }
    command.querySelector('b').textContent = mode === 'stats' ? '--stats' : '--format';
    command.querySelector('span').textContent = mode === 'stats' ? '' : ' ' + mode;
    output.scrollTo(0, 0);
  });
}

const wrap = document.querySelector('#wrap');
wrap.addEventListener('click', () => {
  wrap.setAttribute('aria-pressed', output.classList.toggle('wrap'));
});

const notice = document.querySelector('.notice');
let dismiss;
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const code = document.getElementById(button.dataset.copy);
    let copied = false;
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
      copied = true;
    } catch {
      // Select the command for manual copying if clipboard access is disabled.
      const selection = window.getSelection();
      selection.selectAllChildren(code);
      copied = document.execCommand('copy');
      if (copied) selection.removeAllRanges();
    }
    const chinese = root.lang === 'zh-CN';
    notice.textContent = copied
      ? (chinese ? '命令已复制' : 'Command copied')
      : (chinese ? '请手动复制选中的命令' : 'Copy the selected command manually');
    clearTimeout(dismiss);
    dismiss = setTimeout(() => { notice.textContent = ''; }, 2400);
  });
}

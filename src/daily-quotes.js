const QUOTES_STORAGE_KEY = 'scienceTabDailyQuotes';
const CUSTOM_QUOTE_STORAGE_KEY = 'scienceTabCustomDailyQuote';

const defaultDailyQuotes = [
  '你的每一天都值得期待',
  '今天也会有好事发生',
  '慢慢来，也很快',
  '保持热爱，奔赴山海',
  '认真生活的人，自带光芒',
  '生活不是比赛',
  '允许一切发生',
  '日日有成长，万事有回响',
  '去见想见的人，去做想做的事',
  '世界正在悄悄奖励坚持的人',
  '愿你今天比昨天更接近答案',
  '把普通日子过成值得记住的样子',
  '先开始，再变好',
  '每一步都算数',
  '不用完美，先往前走',
  '风会带来新的消息',
  '愿你的努力都有回声',
  '今天适合重新出发',
  '把时间花在值得的事情上',
  '清醒、坚定、温柔地向前',
  'Stay curious',
  'Keep building',
  'One step at a time',
  'Less but better',
  'Make it happen',
  'Done is better than perfect',
  'Create without fear',
  'Think deeper',
  'Explore faster',
  'Everything starts with an idea',
  '今天的代码会感谢现在的你',
  'Bug 也是一种反馈',
  '先跑起来，再谈完美',
  '灵感通常出现在坚持之后',
  '伟大的论文都从空白页开始',
  'Research is organized curiosity',
  'Paper accepted soon',
  '长期主义者最终会赢',
  '把问题拆小，答案就会靠近',
  '复杂问题，也可以一步一步解决',
  '山高路远，看世界，也找自己',
  '四季很慢，世界很美',
  '清风有度，抬头皆温柔',
  '去发光，而不是被照亮',
  '日子缓缓，生活散散',
  '人间枝头，各自乘流',
  'The future is being built',
  'Ideas into reality',
  'Knowledge begins with questions',
  'Build the future, one tab at a time'
];

function normalizeQuotes(quotes) {
  if (!Array.isArray(quotes)) {
    return [];
  }

  return quotes
    .map((quote) => String(quote || '').trim())
    .filter(Boolean);
}

function shouldMigrateLegacyDefault(quotes) {
  return quotes.length === 1 && ['你的每一天都值得期待', '你的每一天都值得期待。'].includes(quotes[0]);
}

function saveQuotes(quotes) {
  const normalized = normalizeQuotes(quotes);
  const nextQuotes = normalized.length ? normalized : [...defaultDailyQuotes];
  localStorage.setItem(QUOTES_STORAGE_KEY, JSON.stringify(nextQuotes));
  return nextQuotes;
}

function getStoredQuotes() {
  const raw = localStorage.getItem(QUOTES_STORAGE_KEY);

  if (!raw) {
    return saveQuotes(defaultDailyQuotes);
  }

  try {
    const quotes = normalizeQuotes(JSON.parse(raw));

    if (!quotes.length || shouldMigrateLegacyDefault(quotes)) {
      return saveQuotes(defaultDailyQuotes);
    }

    return quotes;
  } catch (error) {
    return saveQuotes(defaultDailyQuotes);
  }
}

function getDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDayIndex(date = new Date()) {
  return Math.floor(date.getTime() / 86400000);
}

function getDailyQuote(date = new Date()) {
  const customQuote = getCustomQuote();
  if (customQuote) {
    return customQuote;
  }

  const quotes = getStoredQuotes();
  const index = getDayIndex(date) % quotes.length;
  return quotes[index];
}

function getCustomQuote() {
  return String(localStorage.getItem(CUSTOM_QUOTE_STORAGE_KEY) || '').trim();
}

function setCustomQuote(quote) {
  const normalizedQuote = String(quote || '').trim();
  if (normalizedQuote) {
    localStorage.setItem(CUSTOM_QUOTE_STORAGE_KEY, normalizedQuote);
  } else {
    localStorage.removeItem(CUSTOM_QUOTE_STORAGE_KEY);
  }

  renderDailyQuote();
  window.dispatchEvent(new CustomEvent('scienceTabDailyQuoteChanged', {
    detail: { quote: normalizedQuote }
  }));
  return normalizedQuote;
}

function formatChineseDate(date = new Date()) {
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[date.getDay()]}`;
}

function renderDailyQuote() {
  const quoteElement = document.getElementById('daily-quote');
  if (quoteElement) {
    quoteElement.textContent = getDailyQuote();
    quoteElement.classList.toggle('has-custom-quote', Boolean(getCustomQuote()));
  }
}

function openDailyQuoteEditor() {
  const currentQuote = getCustomQuote() || getDailyQuote();
  const nextQuote = prompt('修改顶部文字，留空恢复每日随机文案', currentQuote);
  if (nextQuote === null) return;

  setCustomQuote(nextQuote);
}

function renderDate() {
  const dateElement = document.getElementById('app-date');
  if (dateElement) {
    const now = new Date();
    dateElement.textContent = formatChineseDate(now);
    dateElement.setAttribute('datetime', getDateKey(now));
  }
}

function render() {
  renderDate();
  renderDailyQuote();
}

window.ScienceTabDailyQuotes = {
  defaultDailyQuotes,
  formatChineseDate,
  getDailyQuote,
  getCustomQuote,
  getQuotes: getStoredQuotes,
  render,
  saveQuotes,
  setCustomQuote
};

document.addEventListener('DOMContentLoaded', () => {
  getStoredQuotes();
  render();
  const quoteElement = document.getElementById('daily-quote');
  if (quoteElement) {
    quoteElement.tabIndex = 0;
    quoteElement.setAttribute('role', 'button');
    quoteElement.title = '点击修改顶部文字';
    quoteElement.addEventListener('click', openDailyQuoteEditor);
    quoteElement.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openDailyQuoteEditor();
      }
    });
  }
  setInterval(render, 60 * 1000);
});

window.addEventListener('storage', (event) => {
  if (event.key === QUOTES_STORAGE_KEY || event.key === CUSTOM_QUOTE_STORAGE_KEY) {
    renderDailyQuote();
  }
});

const STORAGE_KEY = 'scienceTab.bookmarkGroups';
const MODE_STORAGE_KEY = 'scienceTab.bookmarkGroupMode';
const SINGLE_COLUMNS_STORAGE_KEY = 'scienceTab.singleBookmarkColumns';
const DEFAULT_SINGLE_COLUMNS = 5;
const DEFAULT_GROUP_WIDTH = 50;
const DEFAULT_GROUP_COLUMNS = 4;
const MAX_BOOKMARK_COLUMNS = 12;
const DEFAULT_BOOKMARK_ICON_PATH = '../icons/default-bookmark.png';
const SPECIAL_BOOKMARK_PROTOCOLS = new Set([
  'about:',
  'chrome:',
  'chrome-extension:',
  'edge:',
  'file:',
]);

const defaultBookmarkGroups = [
  {
    id: 'common',
    name: '常用',
    widthPercent: 50,
    columns: 4,
    bookmarks: [
      { id: 'google',  name: 'Google',  url: 'https://www.google.com' },
      { id: 'github',  name: 'GitHub',  url: 'https://github.com' },
      { id: 'chatgpt', name: 'ChatGPT', url: 'https://chat.openai.com' },
      { id: 'claude',  name: 'Claude',  url: 'https://claude.ai' },
    ],
  },
  {
    id: 'research',
    name: '科研',
    widthPercent: 50,
    columns: 4,
    bookmarks: [
      { id: 'scholar',   name: 'Google Scholar',    url: 'https://scholar.google.com' },
      { id: 'arxiv',     name: 'arXiv',             url: 'https://arxiv.org' },
      { id: 'pubmed',    name: 'PubMed',            url: 'https://pubmed.ncbi.nlm.nih.gov' },
      { id: 'semantic',  name: 'Semantic Scholar',  url: 'https://www.semanticscholar.org' },
      { id: 'connpaper', name: 'Connected Papers',  url: 'https://www.connectedpapers.com' },
      { id: 'springer',  name: 'Springer',          url: 'https://link.springer.com' },
      { id: 'elsevier',  name: 'ScienceDirect',     url: 'https://www.sciencedirect.com' },
      { id: 'ieee',      name: 'IEEE Xplore',       url: 'https://ieeexplore.ieee.org' },
    ],
  },
  {
    id: 'tools',
    name: '工具',
    widthPercent: 50,
    columns: 4,
    bookmarks: [
      { id: 'overleaf',    name: 'Overleaf',      url: 'https://www.overleaf.com' },
      { id: 'zotero',      name: 'Zotero',        url: 'https://www.zotero.org' },
      { id: 'researchgate',name: 'ResearchGate',  url: 'https://www.researchgate.net' },
      { id: 'notion',      name: 'Notion',        url: 'https://www.notion.so' },
    ],
  },
  {
    id: 'ai',
    name: 'AI',
    widthPercent: 50,
    columns: 4,
    bookmarks: [
      { id: 'perplexity', name: 'Perplexity', url: 'https://www.perplexity.ai' },
      { id: 'kimi',       name: 'Kimi',       url: 'https://kimi.moonshot.cn' },
      { id: 'doubao',     name: '豆包',        url: 'https://www.doubao.com' },
      { id: 'deepseek',   name: 'DeepSeek',   url: 'https://chat.deepseek.com' },
    ],
  },
];

let bookmarkGroups = [];
let activeMenu = null;
let isGroupMode = false;
let hasInitialized = false;
let singleBookmarkColumns = DEFAULT_SINGLE_COLUMNS;
let renderToken = 0;
let resizeRenderTimer = 0;

function cloneDefaultGroups() {
  return defaultBookmarkGroups.map(group => ({
    ...group,
    bookmarks: group.bookmarks.map(bookmark => ({ ...bookmark })),
  }));
}

function createId(prefix) {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeUrl(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) {
    throw new Error('URL 不能为空');
  }

  const withProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(value) ? value : `https://${value}`;
  const url = new URL(withProtocol);
  return url.href;
}

function getDomain(url) {
  return getHttpUrlInfo(url)?.domain || '';
}

function getDefaultBookmarkIconUrl() {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      return chrome.runtime.getURL('icons/default-bookmark.png');
    }
  } catch (error) {
    // Fall through to the relative path for ordinary web previews.
  }

  return DEFAULT_BOOKMARK_ICON_PATH;
}

function getHttpUrlInfo(rawUrl) {
  try {
    const value = String(rawUrl || '').trim();
    if (!value) return null;

    const href = /^[a-z][a-z\d+\-.]*:/i.test(value) ? value : `https://${value}`;
    const parsedUrl = new URL(href);
    if (SPECIAL_BOOKMARK_PROTOCOLS.has(parsedUrl.protocol)
      || (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:')) {
      return null;
    }

    const domain = parsedUrl.hostname.replace(/^www\./i, '');
    if (!domain) return null;

    return {
      href: parsedUrl.href,
      domain,
    };
  } catch (error) {
    return null;
  }
}

function getFaviconUrl(url, size = 64) {
  const info = getHttpUrlInfo(url);
  if (!info) return getDefaultBookmarkIconUrl();

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      return chrome.runtime.getURL(`_favicon/?pageUrl=${encodeURIComponent(info.href)}&size=${size}`);
    }
  } catch (error) {
    // Fall through to the default icon outside the extension runtime.
  }

  return getDefaultBookmarkIconUrl();
}

function getFaviconCandidates(bookmark = {}) {
  const candidates = [];
  if (bookmark?.icon) candidates.push(bookmark.icon);
  candidates.push(getFaviconUrl(bookmark?.url));
  candidates.push(getDefaultBookmarkIconUrl());

  return [...new Set(candidates.filter(Boolean))];
}

function normalizeBookmark(bookmark, index) {
  if (!bookmark || typeof bookmark !== 'object') return null;

  let url;
  try {
    url = normalizeUrl(bookmark.url);
  } catch (error) {
    return null;
  }

  const domain = getDomain(url);
  const name = String(bookmark.name || domain || `书签 ${index + 1}`).trim();
  const icon = typeof bookmark.icon === 'string' ? bookmark.icon.trim() : '';

  return {
    id: String(bookmark.id || createId('bookmark')),
    name: name || domain || `书签 ${index + 1}`,
    url,
    ...(icon ? { icon } : {}),
  };
}

function clampGroupWidth(value) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return DEFAULT_GROUP_WIDTH;
  return Math.min(100, Math.max(20, parsed));
}

function clampGroupColumns(value) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return DEFAULT_GROUP_COLUMNS;
  return Math.min(MAX_BOOKMARK_COLUMNS, Math.max(1, parsed));
}

function getResponsiveColumnLimit() {
  const width = window.innerWidth || document.documentElement.clientWidth || 1280;
  if (width <= 480) return 2;
  if (width <= 760) return 3;
  if (width <= 1024) return 4;
  return MAX_BOOKMARK_COLUMNS;
}

function getEffectiveSingleColumns() {
  return Math.min(singleBookmarkColumns, getResponsiveColumnLimit());
}

function getEffectiveGroupColumns(columns) {
  return Math.min(clampGroupColumns(columns), getResponsiveColumnLimit());
}

function normalizeGroups(value) {
  if (!Array.isArray(value) || value.length === 0) {
    return cloneDefaultGroups();
  }

  const groups = value
    .map((group, groupIndex) => {
      if (!group || typeof group !== 'object') return null;

      const name = String(group.name || `分组 ${groupIndex + 1}`).trim();
      const rawBookmarks = Array.isArray(group.bookmarks) ? group.bookmarks : [];
      const bookmarks = rawBookmarks
        .map((bookmark, bookmarkIndex) => normalizeBookmark(bookmark, bookmarkIndex))
        .filter(Boolean);

      return {
        id: String(group.id || createId('group')),
        name: name || `分组 ${groupIndex + 1}`,
        widthPercent: clampGroupWidth(group.widthPercent),
        columns: clampGroupColumns(group.columns),
        bookmarks,
      };
    })
    .filter(Boolean);

  return groups.length > 0 ? groups : cloneDefaultGroups();
}

function loadGroups() {
  const stored = localStorage.getItem(STORAGE_KEY);

  if (!stored) {
    const defaults = cloneDefaultGroups();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
    return defaults;
  }

  try {
    const groups = normalizeGroups(JSON.parse(stored));
    if (JSON.stringify(groups) !== stored) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(groups));
    }
    return groups;
  } catch (error) {
    const defaults = cloneDefaultGroups();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
    return defaults;
  }
}

function saveGroups(groups) {
  bookmarkGroups = normalizeGroups(groups);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarkGroups));
}

function clampSingleBookmarkColumns(value) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return DEFAULT_SINGLE_COLUMNS;
  return Math.min(MAX_BOOKMARK_COLUMNS, Math.max(1, parsed));
}

function loadSingleBookmarkColumns() {
  return clampSingleBookmarkColumns(localStorage.getItem(SINGLE_COLUMNS_STORAGE_KEY));
}

function saveSingleBookmarkColumns(value) {
  singleBookmarkColumns = clampSingleBookmarkColumns(value);
  localStorage.setItem(SINGLE_COLUMNS_STORAGE_KEY, String(singleBookmarkColumns));
}

function loadGroupMode() {
  const stored = localStorage.getItem(MODE_STORAGE_KEY);
  return stored === 'custom' || stored === 'true';
}

function saveGroupMode(enabled) {
  isGroupMode = Boolean(enabled);
  localStorage.setItem(MODE_STORAGE_KEY, isGroupMode ? 'custom' : 'single');
}

function syncModeToggle() {
  const card = document.getElementById('bookmark-mode-toggle-card');
  const toggle = document.getElementById('bookmark-group-mode-toggle');
  if (!card || !toggle) return;

  card.classList.toggle('is-active', isGroupMode);
  toggle.setAttribute('aria-checked', String(isGroupMode));
  toggle.title = isGroupMode ? '关闭自定义分组' : '开启自定义分组';
}

function initModeToggle() {
  const card = document.getElementById('bookmark-mode-toggle-card');
  const toggle = document.getElementById('bookmark-group-mode-toggle');
  if (!card || !toggle) return;

  const handleToggle = () => {
    saveGroupMode(!isGroupMode);
    syncModeToggle();
    renderBookmarkGroups();
  };

  toggle.addEventListener('click', event => {
    event.stopPropagation();
    handleToggle();
  });

  card.addEventListener('click', event => {
    if (event.target === toggle) return;
    handleToggle();
  });

  syncModeToggle();
}

function syncSingleColumnsControl() {
  const slider = document.getElementById('single-bookmark-columns-slider');
  const value = document.getElementById('single-bookmark-columns-value');
  if (!slider || !value) return;

  slider.value = String(singleBookmarkColumns);
  value.textContent = String(singleBookmarkColumns);
}

function initSingleColumnsControl() {
  const slider = document.getElementById('single-bookmark-columns-slider');
  if (!slider) return;

  slider.addEventListener('input', () => {
    saveSingleBookmarkColumns(slider.value);
    syncSingleColumnsControl();
    renderBookmarkGroups();
  });

  syncSingleColumnsControl();
}

function initBrowserBookmarkListeners() {
  if (!hasBrowserBookmarksApi()) return;

  [
    'onCreated',
    'onRemoved',
    'onChanged',
    'onMoved',
    'onChildrenReordered',
    'onImportEnded',
  ].forEach(eventName => {
    const event = chrome.bookmarks[eventName];
    if (event && typeof event.addListener === 'function') {
      event.addListener(() => {
        if (!isGroupMode) {
          renderBookmarkGroups();
        }
      });
    }
  });
}

function findGroup(groupId) {
  return bookmarkGroups.find(group => group.id === groupId);
}

function findBookmark(groupId, bookmarkId) {
  const group = findGroup(groupId);
  if (!group) return null;

  return group.bookmarks.find(bookmark => bookmark.id === bookmarkId) || null;
}

function closeActiveMenu() {
  if (activeMenu) {
    activeMenu.remove();
    activeMenu = null;
  }
}

function positionFloatingPanel(panel, anchor) {
  const rect = anchor.getBoundingClientRect();
  const panelWidth = 172;
  const panelHeight = panel.offsetHeight || 120;
  const left = Math.min(
    window.innerWidth - panelWidth - 12,
    Math.max(12, rect.right - panelWidth)
  );
  const top = Math.min(
    window.innerHeight - panelHeight - 12,
    Math.max(12, rect.bottom + 8)
  );

  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

function createMenuButton(label, onClick, danger = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `st-bookmark-menu-item${danger ? ' danger' : ''}`;
  button.textContent = label;
  button.addEventListener('click', () => {
    closeActiveMenu();
    onClick();
  });
  return button;
}

function openGroupMenu(anchor, groupId) {
  const group = findGroup(groupId);
  if (!group) return;

  closeActiveMenu();

  const menu = document.createElement('div');
  menu.className = 'st-bookmark-menu';
  menu.appendChild(createMenuButton('重命名分组', () => openGroupModal(group)));
  menu.appendChild(createMenuButton('布局设置', () => openGroupLayoutModal(group)));
  menu.appendChild(createMenuButton('添加书签', () => openBookmarkModal(group.id)));
  menu.appendChild(createMenuButton('删除分组', () => deleteGroup(group.id), true));

  document.body.appendChild(menu);
  positionFloatingPanel(menu, anchor);
  activeMenu = menu;
}

function openBookmarkMenu(anchor, groupId, bookmarkId) {
  const bookmark = findBookmark(groupId, bookmarkId);
  if (!bookmark) return;

  closeActiveMenu();

  const menu = document.createElement('div');
  menu.className = 'st-bookmark-menu st-bookmark-menu-compact';
  menu.appendChild(createMenuButton('编辑书签', () => openBookmarkModal(groupId, bookmark)));
  menu.appendChild(createMenuButton('删除书签', () => deleteBookmark(groupId, bookmarkId), true));

  document.body.appendChild(menu);
  positionFloatingPanel(menu, anchor);
  activeMenu = menu;
}

function canManageBookmark(bookmark) {
  return Boolean(bookmark?.browserBookmarkId) || !bookmark?.readonly;
}

function openBookmarkActionsMenu(anchor, group, bookmark) {
  if (!canManageBookmark(bookmark)) return;

  if (bookmark.browserBookmarkId) {
    openBrowserBookmarkMenu(anchor, bookmark);
    return;
  }

  const sourceGroupId = bookmark.sourceGroupId || group.id;
  openBookmarkMenu(anchor, sourceGroupId, bookmark.id);
}

function openBrowserBookmarkMenu(anchor, bookmark) {
  if (!bookmark?.browserBookmarkId) return;

  closeActiveMenu();

  const menu = document.createElement('div');
  menu.className = 'st-bookmark-menu st-bookmark-menu-compact';
  menu.appendChild(createMenuButton('编辑书签', () => openBrowserBookmarkModal(bookmark)));
  menu.appendChild(createMenuButton('删除书签', () => deleteBrowserBookmark(bookmark), true));

  document.body.appendChild(menu);
  positionFloatingPanel(menu, anchor);
  activeMenu = menu;
}

function hasBrowserBookmarksApi() {
  return typeof chrome !== 'undefined'
    && chrome.bookmarks
    && typeof chrome.bookmarks.getTree === 'function';
}

function getBrowserBookmarkTree() {
  return new Promise(resolve => {
    if (!hasBrowserBookmarksApi()) {
      resolve(null);
      return;
    }

    try {
      chrome.bookmarks.getTree(tree => {
        if (chrome.runtime?.lastError) {
          console.warn('读取浏览器书签失败:', chrome.runtime.lastError.message);
          resolve([]);
          return;
        }

        resolve(Array.isArray(tree) ? tree : []);
      });
    } catch (error) {
      console.warn('读取浏览器书签失败:', error);
      resolve([]);
    }
  });
}

function flattenBrowserBookmarks(nodes, result = []) {
  if (!Array.isArray(nodes)) {
    return result;
  }

  nodes.forEach(node => {
    if (!node || typeof node !== 'object') {
      return;
    }

    if (node.url) {
      const domain = getDomain(node.url);
      result.push({
        id: `browser_${node.id || createId('browser')}`,
        browserBookmarkId: node.id,
        name: node.title || domain || '未命名书签',
        url: node.url,
      });
      return;
    }

    if (Array.isArray(node.children)) {
      flattenBrowserBookmarks(node.children, result);
    }
  });

  return result;
}

async function loadSingleModeBookmarks() {
  const tree = await getBrowserBookmarkTree();
  if (tree !== null) {
    return flattenBrowserBookmarks(tree);
  }

  return getFlattenedBookmarks().map(bookmark => ({
    ...bookmark,
    readonly: true,
  }));
}

function deleteGroup(groupId) {
  const group = findGroup(groupId);
  if (!group) return;

  if (bookmarkGroups.length <= 1) {
    alert('至少保留一个书签分组');
    return;
  }

  if (!confirm(`删除分组“${group.name}”？分组内书签也会被删除。`)) return;

  saveGroups(bookmarkGroups.filter(item => item.id !== groupId));
  renderBookmarkGroups();
}

function deleteBookmark(groupId, bookmarkId) {
  const bookmark = findBookmark(groupId, bookmarkId);
  if (!bookmark) return;

  if (!confirm(`删除书签“${bookmark.name}”？`)) return;

  saveGroups(bookmarkGroups.map(group => (
    group.id === groupId
      ? { ...group, bookmarks: group.bookmarks.filter(item => item.id !== bookmarkId) }
      : group
  )));
  renderBookmarkGroups();
}

function updateBrowserBookmark(bookmarkId, changes) {
  return new Promise((resolve, reject) => {
    if (!hasBrowserBookmarksApi() || !bookmarkId) {
      reject(new Error('当前环境无法编辑浏览器书签'));
      return;
    }

    chrome.bookmarks.update(String(bookmarkId), changes, result => {
      if (chrome.runtime?.lastError) {
        reject(new Error(chrome.runtime.lastError.message || '浏览器书签编辑失败'));
        return;
      }

      resolve(result);
    });
  });
}

function removeBrowserBookmark(bookmarkId) {
  return new Promise((resolve, reject) => {
    if (!hasBrowserBookmarksApi() || !bookmarkId) {
      reject(new Error('当前环境无法删除浏览器书签'));
      return;
    }

    chrome.bookmarks.remove(String(bookmarkId), () => {
      if (chrome.runtime?.lastError) {
        reject(new Error(chrome.runtime.lastError.message || '浏览器书签删除失败'));
        return;
      }

      resolve();
    });
  });
}

async function deleteBrowserBookmark(bookmark) {
  if (!confirm(`删除书签“${bookmark.name}”？`)) return;

  try {
    await removeBrowserBookmark(bookmark.browserBookmarkId);
    renderBookmarkGroups();
  } catch (error) {
    alert(error.message || '浏览器书签删除失败');
  }
}

function createIconImage(bookmark) {
  const image = document.createElement('img');
  const candidates = getFaviconCandidates(bookmark);
  let fallbackIndex = 0;

  image.alt = '';
  image.loading = 'lazy';
  image.referrerPolicy = 'no-referrer';
  image.src = candidates[fallbackIndex] || getDefaultBookmarkIconUrl();
  image.onerror = () => {
    fallbackIndex += 1;
    if (fallbackIndex < candidates.length) {
      image.src = candidates[fallbackIndex];
      return;
    }

    image.onerror = null;
    image.src = getDefaultBookmarkIconUrl();
  };
  return image;
}

function createBookmarkTile(group, bookmark) {
  const item = document.createElement('div');
  item.className = 'st-bookmark-item';

  const link = document.createElement('a');
  link.className = 'st-bookmark-link';
  link.href = bookmark.url;
  link.title = bookmark.name;

  const icon = document.createElement('span');
  icon.className = 'st-bookmark-icon';
  icon.appendChild(createIconImage(bookmark));

  const name = document.createElement('span');
  name.className = 'st-bookmark-name';
  name.textContent = bookmark.name;

  link.appendChild(icon);
  link.appendChild(name);

  const menuButton = document.createElement('button');
  menuButton.type = 'button';
  menuButton.className = 'st-bookmark-item-menu-button';
  menuButton.textContent = '⋯';
  menuButton.setAttribute('aria-label', `编辑 ${bookmark.name}`);
  menuButton.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    openBookmarkActionsMenu(menuButton, group, bookmark);
  });

  item.addEventListener('contextmenu', event => {
    if (!canManageBookmark(bookmark)) return;
    event.preventDefault();
    event.stopPropagation();
    openBookmarkActionsMenu(item, group, bookmark);
  });

  item.appendChild(link);
  if (canManageBookmark(bookmark)) {
    item.appendChild(menuButton);
  }
  return item;
}

function createGroupCard(group, options = {}) {
  const {
    addTargetGroupId = group.id,
    virtual = false,
    showAddButton = true,
    subgroup = false,
  } = options;
  const card = document.createElement('section');
  card.className = `st-bookmark-group${virtual ? ' st-bookmark-group-single' : ''}${subgroup ? ' st-bookmark-subgroup' : ''}`;
  card.dataset.groupId = group.id;

  if (subgroup) {
    card.style.setProperty('--group-width', `${clampGroupWidth(group.widthPercent)}%`);
  }

  const header = document.createElement('div');
  header.className = 'st-bookmark-group-header';

  const title = document.createElement('h2');
  title.className = 'st-bookmark-group-title';
  title.textContent = group.name;

  const actions = document.createElement('div');
  actions.className = 'st-bookmark-group-actions';

  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.className = 'st-bookmark-icon-button';
  addButton.textContent = '+';
  addButton.setAttribute('aria-label', `向 ${group.name} 添加书签`);
  addButton.addEventListener('click', () => openBookmarkModal(addTargetGroupId));

  const menuButton = document.createElement('button');
  menuButton.type = 'button';
  menuButton.className = 'st-bookmark-icon-button';
  menuButton.textContent = '⋯';
  menuButton.setAttribute('aria-label', `${group.name} 更多操作`);
  menuButton.addEventListener('click', event => {
    event.stopPropagation();
    openGroupMenu(menuButton, group.id);
  });

  if (showAddButton) {
    actions.appendChild(addButton);
  }
  if (!virtual) {
    actions.appendChild(menuButton);
  }
  header.appendChild(title);
  header.appendChild(actions);

  const list = document.createElement('div');
  list.className = 'st-bookmark-list';
  if (subgroup) {
    list.style.setProperty('--group-columns', String(getEffectiveGroupColumns(group.columns)));
  }

  if (group.bookmarks.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'st-bookmark-empty';
    empty.textContent = '暂无书签';
    list.appendChild(empty);
  } else {
    group.bookmarks.forEach(bookmark => {
      list.appendChild(createBookmarkTile(group, bookmark));
    });
  }

  card.appendChild(header);
  card.appendChild(list);
  return card;
}

function getFlattenedBookmarks() {
  return bookmarkGroups.flatMap(group => (
    group.bookmarks.map(bookmark => ({
      ...bookmark,
      sourceGroupId: group.id,
    }))
  ));
}

function createCustomGroupsShell(groupsGrid) {
  const shell = document.createElement('section');
  shell.className = 'st-bookmark-group st-bookmark-group-single st-custom-bookmark-shell';

  const header = document.createElement('div');
  header.className = 'st-bookmark-group-header';

  const title = document.createElement('h2');
  title.className = 'st-bookmark-group-title';
  title.textContent = '收藏夹栏';

  const actions = document.createElement('div');
  actions.className = 'st-bookmark-group-actions';

  const addGroupButton = document.createElement('button');
  addGroupButton.type = 'button';
  addGroupButton.className = 'st-bookmark-icon-button';
  addGroupButton.textContent = '+';
  addGroupButton.setAttribute('aria-label', '新建分组');
  addGroupButton.addEventListener('click', () => openGroupModal());

  actions.appendChild(addGroupButton);
  header.appendChild(title);
  header.appendChild(actions);

  shell.appendChild(header);
  shell.appendChild(groupsGrid);
  return shell;
}

async function renderBookmarkGroups() {
  const container = document.getElementById('bookmark-sections');
  if (!container || container.dataset.mode !== 'custom') return;

  const currentRenderToken = ++renderToken;
  closeActiveMenu();
  syncModeToggle();
  container.className = `science-bookmark-desktop ${isGroupMode ? 'is-group-mode' : 'is-single-mode'}`;
  container.dataset.viewMode = isGroupMode ? 'custom' : 'single';
  container.style.setProperty('--single-bookmark-columns', String(getEffectiveSingleColumns()));
  container.innerHTML = '';

  const groupsGrid = document.createElement('div');
  groupsGrid.className = 'st-bookmark-groups';

  if (isGroupMode) {
    groupsGrid.classList.add('st-custom-bookmark-groups');

    bookmarkGroups.forEach(group => {
      groupsGrid.appendChild(createGroupCard(group, { subgroup: true }));
    });

    container.appendChild(createCustomGroupsShell(groupsGrid));
  } else {
    const loadingGroup = {
      id: 'single-bookmark-bar',
      name: '收藏夹栏',
      bookmarks: [],
    };
    groupsGrid.appendChild(createGroupCard(loadingGroup, {
      virtual: true,
      showAddButton: false,
    }));
    container.appendChild(groupsGrid);

    const bookmarks = await loadSingleModeBookmarks();
    if (currentRenderToken !== renderToken || isGroupMode) return;

    const singleGroup = {
      id: 'single-bookmark-bar',
      name: '收藏夹栏',
      bookmarks,
    };
    groupsGrid.innerHTML = '';
    groupsGrid.appendChild(createGroupCard(singleGroup, {
      addTargetGroupId: bookmarkGroups[0]?.id,
      virtual: true,
      showAddButton: true,
    }));
    return;
  }

}

function createModal(titleText, bodyBuilder, onSave) {
  closeActiveMenu();

  const backdrop = document.createElement('div');
  backdrop.className = 'st-modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'st-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');

  const header = document.createElement('div');
  header.className = 'st-modal-header';

  const title = document.createElement('h2');
  title.className = 'st-modal-title';
  title.textContent = titleText;

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'st-modal-close';
  closeButton.textContent = '×';
  closeButton.setAttribute('aria-label', '关闭');

  header.appendChild(title);
  header.appendChild(closeButton);

  const form = document.createElement('form');
  form.className = 'st-modal-form';

  bodyBuilder(form);

  const actions = document.createElement('div');
  actions.className = 'st-modal-actions';

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'st-modal-secondary';
  cancelButton.textContent = '取消';

  const saveButton = document.createElement('button');
  saveButton.type = 'submit';
  saveButton.className = 'st-modal-primary';
  saveButton.textContent = '保存';

  actions.appendChild(cancelButton);
  actions.appendChild(saveButton);
  form.appendChild(actions);

  modal.appendChild(header);
  modal.appendChild(form);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  let onKeyDown = null;
  const closeModal = () => {
    backdrop.remove();
    if (onKeyDown) {
      document.removeEventListener('keydown', onKeyDown);
    }
  };

  closeButton.addEventListener('click', closeModal);
  cancelButton.addEventListener('click', closeModal);
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) closeModal();
  });

  onKeyDown = event => {
    if (event.key === 'Escape') {
      closeModal();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  form.addEventListener('submit', async event => {
    event.preventDefault();

    try {
      await Promise.resolve(onSave(form));
      closeModal();
      renderBookmarkGroups();
    } catch (error) {
      const message = form.querySelector('.st-modal-error');
      if (message) {
        message.textContent = error.message || '保存失败，请检查输入';
      }
    }
  });

  const firstInput = form.querySelector('input, select');
  firstInput?.focus();
}

function addField(form, id, labelText, value = '', type = 'text', required = false) {
  const label = document.createElement('label');
  label.className = 'st-field';
  label.htmlFor = id;

  const text = document.createElement('span');
  text.textContent = labelText;

  const input = document.createElement('input');
  input.id = id;
  input.name = id;
  input.type = type;
  input.value = value;
  input.required = required;
  input.autocomplete = 'off';

  label.appendChild(text);
  label.appendChild(input);
  form.appendChild(label);

  return input;
}

function addGroupSelect(form, currentGroupId) {
  const label = document.createElement('label');
  label.className = 'st-field';
  label.htmlFor = 'bookmark-group';

  const text = document.createElement('span');
  text.textContent = '分组';

  const select = document.createElement('select');
  select.id = 'bookmark-group';
  select.name = 'bookmark-group';

  bookmarkGroups.forEach(group => {
    const option = document.createElement('option');
    option.value = group.id;
    option.textContent = group.name;
    option.selected = group.id === currentGroupId;
    select.appendChild(option);
  });

  label.appendChild(text);
  label.appendChild(select);
  form.appendChild(label);

  return select;
}

function addErrorMessage(form) {
  const message = document.createElement('p');
  message.className = 'st-modal-error';
  form.appendChild(message);
  return message;
}

function openGroupModal(group = null) {
  createModal(group ? '重命名分组' : '新建分组', form => {
    addField(form, 'group-name', '分组名称', group?.name || '', 'text', true);
    addErrorMessage(form);
  }, form => {
    const name = form.elements['group-name'].value.trim();
    if (!name) throw new Error('请输入分组名称');

    if (group) {
      saveGroups(bookmarkGroups.map(item => (
        item.id === group.id ? { ...item, name } : item
      )));
      return;
    }

    saveGroups([
      ...bookmarkGroups,
      {
        id: createId('group'),
        name,
        bookmarks: [],
      },
    ]);
  });
}

function addRangeField(form, id, labelText, value, min, max, suffix = '') {
  const field = document.createElement('label');
  field.className = 'st-field st-range-field';
  field.htmlFor = id;

  const header = document.createElement('span');
  header.className = 'st-range-header';

  const label = document.createElement('span');
  label.textContent = labelText;

  const output = document.createElement('span');
  output.className = 'st-range-value';
  output.textContent = `${value}${suffix}`;

  const input = document.createElement('input');
  input.id = id;
  input.name = id;
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = '1';
  input.value = String(value);

  input.addEventListener('input', () => {
    output.textContent = `${input.value}${suffix}`;
  });

  header.appendChild(label);
  header.appendChild(output);
  field.appendChild(header);
  field.appendChild(input);
  form.appendChild(field);

  return input;
}

function openGroupLayoutModal(group) {
  createModal('分组布局', form => {
    addRangeField(form, 'group-width', '分组长度', clampGroupWidth(group.widthPercent), 20, 100, '%');
    addRangeField(form, 'group-columns', '每行书签数', clampGroupColumns(group.columns), 1, MAX_BOOKMARK_COLUMNS);
    addErrorMessage(form);
  }, form => {
    const widthPercent = clampGroupWidth(form.elements['group-width'].value);
    const columns = clampGroupColumns(form.elements['group-columns'].value);

    saveGroups(bookmarkGroups.map(item => (
      item.id === group.id
        ? { ...item, widthPercent, columns }
        : item
    )));
  });
}

// ── 推荐网址数据 ──────────────────────────────────────────
const RECOMMENDED_BOOKMARKS = [
  {
    category: '科研',
    items: [
      { name: 'Google Scholar',   url: 'https://scholar.google.com' },
      { name: 'arXiv',            url: 'https://arxiv.org' },
      { name: 'PubMed',           url: 'https://pubmed.ncbi.nlm.nih.gov' },
      { name: 'Semantic Scholar', url: 'https://www.semanticscholar.org' },
      { name: 'Connected Papers', url: 'https://www.connectedpapers.com' },
      { name: 'Web of Science',   url: 'https://www.webofscience.com' },
      { name: 'IEEE Xplore',      url: 'https://ieeexplore.ieee.org' },
      { name: 'ScienceDirect',    url: 'https://www.sciencedirect.com' },
      { name: 'Springer',         url: 'https://link.springer.com' },
      { name: 'Nature',           url: 'https://www.nature.com' },
      { name: 'Science',          url: 'https://www.science.org' },
      { name: 'ResearchGate',     url: 'https://www.researchgate.net' },
    ],
  },
  {
    category: '写作 & 工具',
    items: [
      { name: 'Overleaf',   url: 'https://www.overleaf.com' },
      { name: 'Zotero',     url: 'https://www.zotero.org' },
      { name: 'Mendeley',   url: 'https://www.mendeley.com' },
      { name: 'Notion',     url: 'https://www.notion.so' },
      { name: 'GitHub',     url: 'https://github.com' },
      { name: 'Wolfram|Alpha', url: 'https://www.wolframalpha.com' },
    ],
  },
  {
    category: 'AI',
    items: [
      { name: 'ChatGPT',    url: 'https://chat.openai.com' },
      { name: 'Claude',     url: 'https://claude.ai' },
      { name: 'Perplexity', url: 'https://www.perplexity.ai' },
      { name: 'DeepSeek',   url: 'https://chat.deepseek.com' },
      { name: 'Kimi',       url: 'https://kimi.moonshot.cn' },
      { name: '豆包',        url: 'https://www.doubao.com' },
    ],
  },
];

// ── 添加书签弹窗（含推荐 + 自定义） ────────────────────────
function openAddBookmarkModal(groupId) {
  closeActiveMenu();

  // If there are no custom groups yet, seed defaults so the modal has somewhere to add bookmarks
  if (bookmarkGroups.length === 0) {
    saveGroups(cloneDefaultGroups());
  }

  const currentGroupId = groupId || bookmarkGroups[0]?.id;

  // 收集当前所有已添加的 URL（用于标记已添加状态）
  const existingUrls = new Set(
    bookmarkGroups.flatMap(g => g.bookmarks.map(b => b.url))
  );

  const backdrop = document.createElement('div');
  backdrop.className = 'st-modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'st-modal st-add-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');

  // ── 标题栏 ──
  const header = document.createElement('div');
  header.className = 'st-modal-header';
  const title = document.createElement('h2');
  title.className = 'st-modal-title';
  title.textContent = '添加书签';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'st-modal-close';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', '关闭');
  header.appendChild(title);
  header.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'st-add-modal-body';

  // ── 推荐网址区域 ──
  const recSection = document.createElement('div');
  recSection.className = 'st-rec-section';

  const recHeading = document.createElement('p');
  recHeading.className = 'st-rec-heading';
  recHeading.textContent = '推荐网址';
  recSection.appendChild(recHeading);

  RECOMMENDED_BOOKMARKS.forEach(({ category, items }) => {
    const catWrap = document.createElement('div');
    catWrap.className = 'st-rec-category';

    const catLabel = document.createElement('span');
    catLabel.className = 'st-rec-cat-label';
    catLabel.textContent = category;
    catWrap.appendChild(catLabel);

    const grid = document.createElement('div');
    grid.className = 'st-rec-grid';

    items.forEach(item => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'st-rec-chip';
      if (existingUrls.has(item.url)) chip.classList.add('added');

      const favicon = createIconImage(item);
      favicon.className = 'st-rec-favicon';

      const label = document.createElement('span');
      label.textContent = item.name;

      const check = document.createElement('span');
      check.className = 'st-rec-check';
      check.textContent = '✓';

      chip.appendChild(favicon);
      chip.appendChild(label);
      chip.appendChild(check);

      chip.addEventListener('click', () => {
        if (chip.classList.contains('added')) return;
        const targetGroup = findGroup(currentGroupId);
        if (!targetGroup) return;
        const newBookmark = {
          id: createId('bookmark'),
          name: item.name,
          url: item.url,
        };
        saveGroups(bookmarkGroups.map(g =>
          g.id === currentGroupId
            ? { ...g, bookmarks: [...g.bookmarks, newBookmark] }
            : g
        ));
        chip.classList.add('added');
        existingUrls.add(item.url);
        if (!isGroupMode) { saveGroupMode(true); syncModeToggle(); }
        renderBookmarkGroups();
      });

      grid.appendChild(chip);
    });

    catWrap.appendChild(grid);
    recSection.appendChild(catWrap);
  });

  body.appendChild(recSection);

  // ── 分隔线 ──
  const divider = document.createElement('div');
  divider.className = 'st-rec-divider';
  const dividerSpan = document.createElement('span');
  dividerSpan.textContent = '自定义网址';
  divider.appendChild(dividerSpan);
  body.appendChild(divider);

  // ── 自定义表单 ──
  const form = document.createElement('form');
  form.className = 'st-modal-form st-custom-form';
  addGroupSelect(form, currentGroupId);
  addField(form, 'bookmark-name', '显示名称', '', 'text', false);
  addField(form, 'bookmark-url', '网址', '', 'text', true);
  addErrorMessage(form);

  const actions = document.createElement('div');
  actions.className = 'st-modal-actions';
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'st-modal-secondary';
  cancelButton.textContent = '关闭';
  const saveButton = document.createElement('button');
  saveButton.type = 'submit';
  saveButton.className = 'st-modal-primary';
  saveButton.textContent = '添加';
  actions.appendChild(cancelButton);
  actions.appendChild(saveButton);
  form.appendChild(actions);
  body.appendChild(form);

  modal.appendChild(header);
  modal.appendChild(body);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  const closeModal = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKeyDown);
  };
  const onKeyDown = e => { if (e.key === 'Escape') closeModal(); };
  closeBtn.addEventListener('click', closeModal);
  cancelButton.addEventListener('click', closeModal);
  backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });
  document.addEventListener('keydown', onKeyDown);

  form.addEventListener('submit', e => {
    e.preventDefault();
    try {
      const targetGroupId = form.elements['bookmark-group'].value;
      const targetGroup = findGroup(targetGroupId);
      if (!targetGroup) throw new Error('请选择有效分组');
      const url = normalizeUrl(form.elements['bookmark-url'].value);
      const domain = getDomain(url);
      const name = form.elements['bookmark-name'].value.trim() || domain || '未命名书签';
      const newBookmark = { id: createId('bookmark'), name, url };
      saveGroups(bookmarkGroups.map(g =>
        g.id === targetGroupId
          ? { ...g, bookmarks: [...g.bookmarks, newBookmark] }
          : g
      ));
      existingUrls.add(url);
      form.elements['bookmark-name'].value = '';
      form.elements['bookmark-url'].value = '';
      if (!isGroupMode) { saveGroupMode(true); syncModeToggle(); }
      renderBookmarkGroups();
      // 短暂提示添加成功
      saveButton.textContent = '已添加 ✓';
      saveButton.disabled = true;
      setTimeout(() => {
        saveButton.textContent = '添加';
        saveButton.disabled = false;
      }, 1200);
    } catch (err) {
      const msg = form.querySelector('.st-modal-error');
      if (msg) msg.textContent = err.message || '保存失败';
    }
  });

  form.querySelector('input')?.focus();
}

function openBrowserBookmarkModal(bookmark) {
  createModal('编辑书签', form => {
    addField(form, 'bookmark-name', '显示名称', bookmark.name || '', 'text', false);
    addField(form, 'bookmark-url', '网址', bookmark.url || '', 'text', true);
    addErrorMessage(form);
  }, async form => {
    const url = normalizeUrl(form.elements['bookmark-url'].value);
    const domain = getDomain(url);
    const title = form.elements['bookmark-name'].value.trim() || domain || '未命名书签';

    await updateBrowserBookmark(bookmark.browserBookmarkId, {
      title,
      url,
    });
  });
}

function openBookmarkModal(groupId, bookmark = null) {
  const currentGroupId = groupId || bookmarkGroups[0]?.id;

  // 添加模式：使用带推荐的新弹窗
  if (!bookmark) {
    openAddBookmarkModal(currentGroupId);
    return;
  }

  // 编辑模式：原有简单表单
  createModal('编辑书签', form => {
    addGroupSelect(form, currentGroupId);
    addField(form, 'bookmark-name', '显示名称', bookmark.name || '', 'text', false);
    addField(form, 'bookmark-url', '网址', bookmark.url || '', 'text', true);
    addField(form, 'bookmark-icon', '图标 URL（可选）', bookmark.icon || '', 'text', false);
    addErrorMessage(form);
  }, form => {
    const targetGroupId = form.elements['bookmark-group'].value;
    const targetGroup = findGroup(targetGroupId);
    if (!targetGroup) throw new Error('请选择有效分组');

    const url = normalizeUrl(form.elements['bookmark-url'].value);
    const domain = getDomain(url);
    const name = form.elements['bookmark-name'].value.trim() || domain || '未命名书签';
    const icon = form.elements['bookmark-icon'].value.trim();
    const nextBookmark = {
      id: bookmark.id,
      name,
      url,
      ...(icon ? { icon } : {}),
    };

    saveGroups(bookmarkGroups.map(group => {
      const bookmarks = group.bookmarks.filter(item => item.id !== bookmark.id);
      if (group.id === targetGroupId) {
        return { ...group, bookmarks: [...bookmarks, nextBookmark] };
      }
      return { ...group, bookmarks };
    }));
  });
}

function initCustomBookmarks() {
  if (hasInitialized) return;

  const container = document.getElementById('bookmark-sections');
  if (!container || container.dataset.mode !== 'custom') return;

  hasInitialized = true;
  bookmarkGroups = loadGroups();
  isGroupMode = loadGroupMode();
  singleBookmarkColumns = loadSingleBookmarkColumns();
  initModeToggle();
  initSingleColumnsControl();
  initBrowserBookmarkListeners();
  renderBookmarkGroups();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCustomBookmarks, { once: true });
} else {
  initCustomBookmarks();
}

document.addEventListener('click', event => {
  if (activeMenu && !activeMenu.contains(event.target)) {
    closeActiveMenu();
  }
});

window.addEventListener('resize', () => {
  closeActiveMenu();
  window.clearTimeout(resizeRenderTimer);
  resizeRenderTimer = window.setTimeout(() => {
    if (hasInitialized) {
      renderBookmarkGroups();
    }
  }, 120);
});
window.addEventListener('scroll', closeActiveMenu, true);

window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY
    && event.key !== MODE_STORAGE_KEY
    && event.key !== SINGLE_COLUMNS_STORAGE_KEY) return;
  if (event.key === STORAGE_KEY) {
    bookmarkGroups = loadGroups();
  }
  if (event.key === MODE_STORAGE_KEY) {
    isGroupMode = loadGroupMode();
  }
  if (event.key === SINGLE_COLUMNS_STORAGE_KEY) {
    singleBookmarkColumns = loadSingleBookmarkColumns();
    syncSingleColumnsControl();
  }
  renderBookmarkGroups();
});

window.ScienceTabBookmarks = {
  defaultBookmarkGroups,
  getGroups: () => bookmarkGroups.map(group => ({
    ...group,
    bookmarks: group.bookmarks.map(bookmark => ({ ...bookmark })),
  })),
  saveGroups,
  getGroupMode: () => isGroupMode,
  setGroupMode: (enabled) => {
    saveGroupMode(enabled);
    renderBookmarkGroups();
  },
  getSingleBookmarkColumns: () => singleBookmarkColumns,
  setSingleBookmarkColumns: (value) => {
    saveSingleBookmarkColumns(value);
    syncSingleColumnsControl();
    renderBookmarkGroups();
  },
  render: renderBookmarkGroups,
  normalizeUrl,
  getFaviconUrl,
};

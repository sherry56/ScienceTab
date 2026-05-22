const BING_WALLPAPER_API = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN';
const BING_ORIGIN = 'https://www.bing.com';
const WALLPAPER_MODE_KEY = 'scienceTab.wallpaperMode';
const BING_CACHE_KEY = 'scienceTab.bingDailyWallpaper';
const USER_WALLPAPERS_KEY = 'userWallpapers';
const CURRENT_WALLPAPER_KEY = 'originalWallpaper';

document.addEventListener('DOMContentLoaded', () => {
  new WallpaperManager();
});

class WallpaperManager {
  constructor() {
    this.mainElement = document.querySelector('main');
    this.wallpaperContainer = document.querySelector('.wallpaper-options');
    this.uploadInput = document.getElementById('upload-wallpaper');
    this.bingOption = null;
    this.userWallpapers = this.loadUserWallpapers();

    this.renderWallpaperOptions();
    this.initializeEventListeners();
    this.initializeWallpaper();
  }

  initializeEventListeners() {
    this.uploadInput?.addEventListener('change', event => this.handleFileUpload(event));

    const resetButton = document.getElementById('reset-wallpaper');
    resetButton?.addEventListener('click', () => this.useBingDailyWallpaper(true));

    document.querySelectorAll('.settings-bg-option').forEach(option => {
      option.addEventListener('click', () => this.handleBackgroundOptionClick(option));
    });
  }

  async initializeWallpaper() {
    try {
      const useDefaultBackground = localStorage.getItem('useDefaultBackground');
      const savedBg = localStorage.getItem('selectedBackground');
      const mode = localStorage.getItem(WALLPAPER_MODE_KEY);
      const savedWallpaper = localStorage.getItem(CURRENT_WALLPAPER_KEY);

      if (useDefaultBackground === 'true' && savedBg) {
        this.applySolidBackground(savedBg);
        return;
      }

      if (mode === 'upload' && savedWallpaper) {
        this.applyWallpaper(savedWallpaper);
        this.markActiveWallpaper(savedWallpaper);
        return;
      }

      await this.useBingDailyWallpaper(false);
    } finally {
      document.documentElement.classList.remove('loading-wallpaper');
    }
  }

  renderWallpaperOptions() {
    if (!this.wallpaperContainer) return;

    this.wallpaperContainer.innerHTML = '';

    this.bingOption = this.createWallpaperOption({
      title: '每日 Bing',
      subtitle: '自动更新',
      url: '',
      className: 'bing-wallpaper-option',
      onClick: () => this.useBingDailyWallpaper(true),
    });
    this.wallpaperContainer.appendChild(this.bingOption);

    this.userWallpapers.forEach(wallpaper => {
      const option = this.createWallpaperOption({
        title: '自定义',
        subtitle: '已上传',
        url: wallpaper.url,
        className: 'uploaded-wallpaper-option',
        onClick: () => this.useUploadedWallpaper(wallpaper.url),
      });
      this.wallpaperContainer.appendChild(option);
    });
  }

  createWallpaperOption({ title, subtitle, url, className, onClick }) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = `wallpaper-option ${className || ''}`.trim();
    option.dataset.wallpaperUrl = url || 'bing-daily';
    option.title = title;

    if (url) {
      option.style.backgroundImage = `url("${url}")`;
    }

    const overlay = document.createElement('span');
    overlay.className = 'wallpaper-option-overlay';

    const titleElement = document.createElement('span');
    titleElement.className = 'wallpaper-option-label';
    titleElement.textContent = title;

    const subtitleElement = document.createElement('span');
    subtitleElement.className = 'wallpaper-option-subtitle';
    subtitleElement.textContent = subtitle;

    overlay.appendChild(titleElement);
    overlay.appendChild(subtitleElement);
    option.appendChild(overlay);
    option.addEventListener('click', onClick);
    return option;
  }

  async useBingDailyWallpaper(forceRefresh) {
    try {
      const wallpaper = await this.getBingDailyWallpaper(forceRefresh);
      if (!wallpaper?.url) throw new Error('Bing wallpaper response is empty');

      localStorage.setItem(WALLPAPER_MODE_KEY, 'bing');
      localStorage.setItem(CURRENT_WALLPAPER_KEY, wallpaper.url);
      localStorage.removeItem('useDefaultBackground');
      localStorage.removeItem('selectedBackground');

      this.applyWallpaper(wallpaper.url);
      if (this.bingOption) {
        this.bingOption.style.backgroundImage = `url("${wallpaper.url}")`;
        this.bingOption.title = wallpaper.copyright || '每日 Bing 壁纸';
      }
      this.clearActiveStates();
      this.bingOption?.classList.add('active');
    } catch (error) {
      console.warn('Bing 每日壁纸加载失败:', error);

      const savedWallpaper = localStorage.getItem(CURRENT_WALLPAPER_KEY);
      if (savedWallpaper) {
        this.applyWallpaper(savedWallpaper);
        this.markActiveWallpaper(savedWallpaper);
      }
    }
  }

  async getBingDailyWallpaper(forceRefresh = false) {
    const today = this.getDateKey();

    if (!forceRefresh) {
      const cached = this.getCachedBingWallpaper();
      if (cached?.date === today && cached.url) {
        return cached;
      }
    }

    const response = await fetch(`${BING_WALLPAPER_API}&_=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Bing wallpaper request failed: ${response.status}`);

    const data = await response.json();
    const image = data?.images?.[0];
    if (!image?.url) throw new Error('Bing wallpaper image is missing');

    const wallpaper = {
      date: today,
      url: image.url.startsWith('http') ? image.url : `${BING_ORIGIN}${image.url}`,
      title: image.title || 'Bing 每日壁纸',
      copyright: image.copyright || '',
    };

    localStorage.setItem(BING_CACHE_KEY, JSON.stringify(wallpaper));
    return wallpaper;
  }

  getCachedBingWallpaper() {
    try {
      return JSON.parse(localStorage.getItem(BING_CACHE_KEY) || 'null');
    } catch (error) {
      localStorage.removeItem(BING_CACHE_KEY);
      return null;
    }
  }

  useUploadedWallpaper(url) {
    if (!url) return;

    localStorage.setItem(WALLPAPER_MODE_KEY, 'upload');
    localStorage.setItem(CURRENT_WALLPAPER_KEY, url);
    localStorage.removeItem('useDefaultBackground');
    localStorage.removeItem('selectedBackground');
    this.applyWallpaper(url);
    this.markActiveWallpaper(url);
  }

  handleBackgroundOptionClick(option) {
    const bgClass = option.getAttribute('data-bg');
    if (!bgClass) return;

    this.clearActiveStates();
    option.classList.add('active');
    localStorage.setItem(WALLPAPER_MODE_KEY, 'solid');
    localStorage.setItem('useDefaultBackground', 'true');
    localStorage.setItem('selectedBackground', bgClass);
    localStorage.removeItem(CURRENT_WALLPAPER_KEY);
    this.clearWallpaper();
    this.applySolidBackground(bgClass);
  }

  applySolidBackground(bgClass) {
    const theme = document.documentElement.getAttribute('data-theme');
    document.documentElement.className = bgClass;
    if (theme) {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }

  async handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert(this.getMessage('pleaseUploadImage', '请上传图片文件'));
      event.target.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert(this.getMessage('fileTooLarge', '图片不能超过 10MB'));
      event.target.value = '';
      return;
    }

    try {
      const dataUrl = await this.readFileAsDataUrl(file);
      const compressedDataUrl = await this.compressImageForStorage(dataUrl);
      this.userWallpapers = [{
        url: compressedDataUrl,
        title: file.name || '自定义壁纸',
        timestamp: Date.now(),
      }];
      localStorage.setItem(USER_WALLPAPERS_KEY, JSON.stringify(this.userWallpapers));
      this.renderWallpaperOptions();
      this.useUploadedWallpaper(compressedDataUrl);
    } catch (error) {
      console.error('处理壁纸时出错:', error);
      alert(this.getMessage('wallpaperSetError', '设置壁纸失败，请重试'));
    } finally {
      event.target.value = '';
    }
  }

  readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = event => resolve(event.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  compressImageForStorage(dataUrl) {
    return new Promise(resolve => {
      const image = new Image();
      image.onload = () => {
        const maxWidth = 1920;
        const scale = Math.min(1, maxWidth / image.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);

        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      image.onerror = () => resolve(dataUrl);
      image.src = dataUrl;
    });
  }

  applyWallpaper(url) {
    if (!url || !this.mainElement) return;

    const backgroundStyle = {
      backgroundImage: `url("${url}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
      backgroundAttachment: 'fixed',
    };

    document.body.classList.add('has-wallpaper');
    document.body.style.setProperty('--wallpaper-image', `url("${url}")`);
    Object.assign(this.mainElement.style, backgroundStyle);
    Object.assign(document.body.style, backgroundStyle);
  }

  clearWallpaper() {
    document.body.classList.remove('has-wallpaper');
    document.body.style.removeProperty('--wallpaper-image');
    document.body.style.backgroundImage = 'none';
    if (this.mainElement) {
      this.mainElement.style.backgroundImage = 'none';
    }
  }

  clearActiveStates() {
    document.querySelectorAll('.settings-bg-option, .wallpaper-option').forEach(option => {
      option.classList.remove('active');
    });
  }

  markActiveWallpaper(url) {
    this.clearActiveStates();
    const option = document.querySelector(`.wallpaper-option[data-wallpaper-url="${CSS.escape(url)}"]`);
    if (option) {
      option.classList.add('active');
    } else if (localStorage.getItem(WALLPAPER_MODE_KEY) === 'bing') {
      this.bingOption?.classList.add('active');
    }
  }

  loadUserWallpapers() {
    try {
      const wallpapers = JSON.parse(localStorage.getItem(USER_WALLPAPERS_KEY) || '[]');
      return Array.isArray(wallpapers)
        ? wallpapers.filter(wallpaper => wallpaper?.url).slice(0, 1)
        : [];
    } catch (error) {
      localStorage.removeItem(USER_WALLPAPERS_KEY);
      return [];
    }
  }

  getDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  getMessage(key, fallback) {
    try {
      return chrome.i18n.getMessage(key) || fallback;
    } catch (error) {
      return fallback;
    }
  }
}

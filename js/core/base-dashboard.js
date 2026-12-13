/**
 * BaseDashboard - 大屏仪表盘基类
 * 提供所有大屏共用的生命周期方法
 */
class BaseDashboard {
    constructor() {
        this.charts = {};
        this.refreshInterval = null;
    }

    /**
     * 从 Chrome Storage 获取设置
     */
    getSettings() {
        return new Promise((resolve, reject) => {
            chrome.storage.sync.get(['apiUrl', 'apiToken', 'refreshInterval', 'zabbixVersion'], (result) => {
                if (chrome.runtime.lastError) {
                    reject(chrome.runtime.lastError);
                } else {
                    resolve(result);
                }
            });
        });
    }

    /**
     * 标准初始化流程
     * 子类可以覆盖此方法实现自定义初始化
     */
    async initialize() {
        this.applyI18n();
        await this.fetchData();
        this.initializeCharts();
        await this.startAutoRefresh();
        this.initWindowResize();
        this.updateLastRefreshTime();
    }

    /**
     * 应用国际化翻译
     * @param {string} titleKey - 页面标题的 i18n key
     */
    applyI18n(titleKey) {
        if (titleKey) {
            document.title = i18n.t(titleKey);
        }
        const elements = document.querySelectorAll('[data-i18n]');
        elements.forEach(element => {
            const key = element.getAttribute('data-i18n');
            if (key) {
                if (element.tagName === 'INPUT' && element.type === 'submit') {
                    element.value = i18n.t(key);
                } else {
                    element.textContent = i18n.t(key);
                }
            }
        });
    }

    /**
     * 监听窗口大小变化，自动 resize 图表
     */
    initWindowResize() {
        this._resizeHandler = () => {
            Object.values(this.charts).forEach(chart => {
                if (chart && typeof chart.resize === 'function') {
                    chart.resize();
                }
            });
        };
        window.addEventListener('resize', this._resizeHandler);
    }

    /**
     * 更新刷新时间显示
     * @param {string} refreshTimeElementId - 左上角刷新时间容器 ID
     * @param {string} fallbackI18nKey - header 时间 fallback 的 i18n key
     * @param {string} [bottomRefreshElementId] - 底部刷新时间元素 ID（可选）
     */
    updateLastRefreshTime(refreshTimeElementId, fallbackI18nKey, bottomRefreshElementId) {
        setTimeout(() => {
            const now = new Date();
            const locale = (typeof i18n !== 'undefined' && i18n.currentLang === 'en') ? 'en-US' : 'zh-CN';
            const timeString = now.toLocaleTimeString(locale, {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
            });

            // 更新 header 刷新时间
            if (window.headerInstance && typeof window.headerInstance.updateLastRefreshTime === 'function') {
                window.headerInstance.updateLastRefreshTime();
            } else if (fallbackI18nKey) {
                const el = document.getElementById('lastRefreshTime');
                if (el) {
                    el.textContent = i18n.t(fallbackI18nKey).replace('{time}', timeString);
                }
            }

            // 更新左上角刷新时间
            if (refreshTimeElementId) {
                const refreshEl = document.getElementById(refreshTimeElementId);
                if (refreshEl) {
                    const valueEl = refreshEl.querySelector('.refresh-value');
                    if (valueEl) valueEl.textContent = timeString;
                }
            }

            // 更新底部刷新时间（如有）
            if (bottomRefreshElementId) {
                const bottomEl = document.getElementById(bottomRefreshElementId);
                if (bottomEl) {
                    const template = i18n.t(fallbackI18nKey) || '最后刷新: {time}';
                    bottomEl.textContent = template.replace('{time}', timeString);
                }
            }
        }, 100);
    }

    /**
     * 启动自动刷新
     * @param {Function} refreshCallback - 刷新时执行的回调
     */
    async startAutoRefresh(refreshCallback) {
        try {
            const settings = await this.getSettings();
            const refreshIntervalMs = parseInt(settings.refreshInterval, 10) || 30000;
            console.log(`Setting auto refresh interval to ${refreshIntervalMs / 1000} seconds`);

            if (this.refreshInterval) clearInterval(this.refreshInterval);

            const callback = refreshCallback || (() => this.fetchData());
            this.refreshInterval = setInterval(() => {
                console.log('Auto refreshing dashboard data...');
                callback();
            }, refreshIntervalMs);
        } catch (error) {
            console.error('Failed to start auto refresh:', error);
            if (this.refreshInterval) clearInterval(this.refreshInterval);
            const callback = refreshCallback || (() => this.fetchData());
            this.refreshInterval = setInterval(() => {
                console.log('Auto refreshing dashboard data (fallback)...');
                callback();
            }, 30000);
        }
    }

    /**
     * 销毁实例，清理资源
     * 子类应调用 super.destroy() 并添加自己的清理逻辑
     */
    destroy() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
        }
        Object.values(this.charts).forEach(chart => {
            if (chart && typeof chart.dispose === 'function') {
                chart.dispose();
            }
        });
        if (this._resizeHandler) {
            window.removeEventListener('resize', this._resizeHandler);
        }
    }

    // 子类必须实现的方法
    async fetchData() {
        throw new Error('Subclass must implement fetchData()');
    }

    initializeCharts() {
        throw new Error('Subclass must implement initializeCharts()');
    }
}

/**
 * 通用大屏页面初始化工具
 * @param {Function} DashboardClass - 大屏类构造函数
 */
async function initDashboardPage(DashboardClass) {
    // 等待 header 加载完成
    let attempts = 0;
    while (!window.headerInstance && attempts < 50) {
        await new Promise(resolve => setTimeout(resolve, 100));
        attempts++;
    }

    const dashboard = new DashboardClass();
    await dashboard.initialize();
    window.dashboardInstance = dashboard;

    window.addEventListener('beforeunload', () => {
        if (window.dashboardInstance) {
            window.dashboardInstance.destroy();
        }
    });

    return dashboard;
}

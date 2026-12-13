/**
 * 公共工具函数
 * 所有页面共享的工具方法
 */

// 安全翻译工具函数
function safeTranslate(key, zhFallback = '', enFallback = '') {
    try {
        if (typeof i18n !== 'undefined' && i18n.t) {
            const translation = i18n.t(key);
            if (translation && translation !== key) {
                return translation;
            }
        }

        // 如果翻译失败，根据当前语言返回合适的fallback
        const currentLang = (typeof i18n !== 'undefined' && i18n.currentLang) ? i18n.currentLang : 'zh';
        return currentLang === 'en' ? (enFallback || zhFallback) : zhFallback;
    } catch (e) {
        console.warn(`Translation failed for key: ${key}`, e);
        const currentLang = (typeof i18n !== 'undefined' && i18n.currentLang) ? i18n.currentLang : 'zh';
        return currentLang === 'en' ? (enFallback || zhFallback) : zhFallback;
    }
}

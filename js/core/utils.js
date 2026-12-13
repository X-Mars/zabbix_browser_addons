/**
 * 公共工具函数
 * 所有页面共享的工具方法
 */

// 安全翻译工具函数
function safeTranslate(key, zhFallback = '', enFallback = '') {
    const language = typeof i18n === 'undefined' ? 'en' : i18n.currentLang;
    try {
        if (typeof i18n !== 'undefined' && i18n.t) {
            const translation = i18n.t(key);
            if (translation && translation !== key) {
                return translation;
            }
        }

    } catch (e) {
        console.warn(`Translation failed for key: ${key}`, e);
    }
    return /^zh(?:-|$)/.test(language) ? zhFallback : (enFallback || zhFallback);
}

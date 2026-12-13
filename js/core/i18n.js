const DEFAULT_LANGUAGE = 'en';

class I18n {
    constructor(messages = translations, preferences = I18n.browserLanguages()) {
        this.messages = messages;
        const { language, locale } = this.resolveLanguage(preferences);
        this.currentLang = language;
        this.locale = locale;
    }

    static browserLanguages() {
        const browser = globalThis.navigator;
        return [
            globalThis.chrome?.i18n?.getUILanguage?.(),
            ...(browser?.languages || []),
            browser?.language
        ];
    }

    resolveLanguage(preferences) {
        for (const preference of preferences) {
            if (typeof preference !== 'string' || !preference.trim()) continue;
            let locale;
            try {
                [locale] = Intl.getCanonicalLocales(preference.trim().replaceAll('_', '-'));
            } catch {
                continue;
            }
            const parts = locale.split('-');
            while (parts.length) {
                const language = parts.join('-');
                if (Object.hasOwn(this.messages, language)) return { language, locale };
                parts.pop();
            }
        }
        return { language: DEFAULT_LANGUAGE, locale: DEFAULT_LANGUAGE };
    }

    t(key, values) {
        const lookup = language => key.split('.').reduce((entry, part) =>
            entry && Object.hasOwn(entry, part) ? entry[part] : undefined, this.messages[language]);
        const message = [lookup(this.currentLang), lookup(DEFAULT_LANGUAGE)].find(value => typeof value === 'string') ?? key;
        if (!values) return message;
        return message.replace(/\{([\w-]+)\}/g, (placeholder, name) =>
            Object.hasOwn(values, name) ? String(values[name]) : placeholder);
    }

    apply(root = document) {
        if (root === document) document.documentElement.lang = this.currentLang;

        const targets = {
            'data-i18n': null, 'data-i18n-title': 'title',
            'data-i18n-placeholder': 'placeholder', 'data-i18n-aria-label': 'aria-label',
            'data-i18n-alt': 'alt'
        };
        const elements = root.querySelectorAll(Object.keys(targets).map(attribute => '[' + attribute + ']').join(', '));
        for (const element of elements) {
            for (const [attribute, target] of Object.entries(targets)) {
                const key = element.getAttribute(attribute);
                if (!key) continue;
                const text = this.t(key);
                if (text === key) continue;
                if (target) {
                    element.setAttribute(target, text);
                } else if (element.tagName === 'INPUT') {
                    element.value = text;
                } else {
                    const textNode = Array.from(element.childNodes).find(node => node.nodeType === 3 && node.textContent.trim());
                    if (element.childElementCount && textNode) textNode.textContent = text + ' ';
                    else if (!element.childElementCount) element.textContent = text;
                }
            }
        }
    }
}

const i18n = new I18n();
document.addEventListener('DOMContentLoaded', () => i18n.apply());

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

function read(path) {
    return readFileSync(join(__dirname, '..', path), 'utf8');
}

function load({ chrome, navigator } = {}) {
    const context = vm.createContext({ chrome, navigator, document: { addEventListener() {} } });
    for (const file of ['js/core/locales.js', 'js/core/i18n.js']) {
        vm.runInContext(read(file), context, { filename: file });
    }
    return vm.runInContext('({ I18n, i18n })', context);
}

test('the browser UI language selects the catalog while retaining regional date formats', () => {
    const { i18n } = load({
        chrome: { i18n: { getUILanguage: () => 'zh-Hant-TW' } },
        navigator: { languages: ['en-US'], language: 'en-US' }
    });
    assert.equal(i18n.currentLang, 'zh');
    assert.equal(i18n.locale, 'zh-Hant-TW');
    assert.equal(i18n.t('settings.title'), '设置');
    assert.equal(i18n.t('time.days'), '天');
});

test('unsupported or malformed language tags fall through the preference list and default to English', () => {
    const { I18n, i18n } = load({
        chrome: { i18n: { getUILanguage: () => 'ja-JP' } },
        navigator: { languages: ['bad tag', 'EN_gb', 'zh-CN'] }
    });
    assert.equal(i18n.currentLang, 'en');
    assert.equal(i18n.locale, 'en-GB');
    assert.equal(new I18n(undefined, ['fr-FR', 'ja-JP']).t('settings.title'), 'Settings');
    assert.equal(load({ navigator: { language: 'zh-CN' } }).i18n.currentLang, 'zh');
    assert.equal(load().i18n.currentLang, 'en');
});

test('new catalogs can match exact regions and fall back to English message by message', () => {
    const { I18n } = load();
    const messages = {
        en: { settings: { title: 'Settings', buttons: { save: 'Save {target}' } } },
        pt: { settings: { title: 'Definições' } },
        'pt-BR': { settings: { title: 'Configurações' } }
    };
    const brazil = new I18n(messages, ['pt-BR']);
    const portugal = new I18n(messages, ['pt-PT']);
    assert.equal(brazil.currentLang, 'pt-BR');
    assert.equal(brazil.t('settings.title'), 'Configurações');
    assert.equal(portugal.currentLang, 'pt');
    assert.equal(portugal.t('settings.title'), 'Definições');
    assert.equal(brazil.t('settings.buttons.save', { target: '$&{literal}' }), 'Save $&{literal}');
    assert.equal(brazil.t('settings.missing'), 'settings.missing');
});

test('every page loads the catalogs first and its static labels are present in both languages', () => {
    const { I18n } = load();
    const pages = ['index', 'settings', 'cmdb', ...Array.from({ length: 9 }, (_, i) => 'dashboard' + (i + 1))];
    const sources = pages.map(page => read(page + '.html'));
    for (const source of sources) {
        const localeIndex = source.indexOf('js/core/locales.js');
        assert.ok(localeIndex !== -1 && localeIndex < source.indexOf('js/core/i18n.js'));
    }
    sources.push(read('js/components/header.js'));
    for (const lang of ['zh', 'en']) {
        const i18n = new I18n(undefined, [lang]);
        for (const source of sources) {
            for (const [, key] of source.matchAll(/\bdata-i18n(?:-[\w-]+)?="([\w.]+)"/g)) {
                const getOwnMessage = key.split('.').reduce((node, part) => node?.[part], i18n.messages[lang]);
                assert.equal(typeof getOwnMessage, 'string', `${lang}: ${key}`);
            }
        }
    }
});

test('extension metadata tokens have a message in each bundled browser locale', () => {
    const manifest = JSON.parse(read('manifest.json'));
    assert.equal(manifest.default_locale, 'en');
    for (const language of ['en', 'zh_CN', 'zh_TW']) {
        const messages = JSON.parse(read(`_locales/${language}/messages.json`));
        for (const value of [manifest.description, manifest.action.default_title]) {
            const name = /^__MSG_(\w+)__$/.exec(value)?.[1];
            assert.ok(messages[name]?.message, `${language}: ${name}`);
        }
    }
});

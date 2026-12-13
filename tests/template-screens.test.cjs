const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const now = 1797134400;

function loadTestScripts() {
    const context = vm.createContext({
        document: { addEventListener() {} },
        navigator: { languages: ['en-US'] }
    });
    const scripts = ['js/core/locales.js', 'js/core/i18n.js', 'js/core/base-dashboard.js', 'js/core/template-screen-data.js', 'js/components/template-dashboard.js',
        ...[5, 6, 7, 8, 9].map(number => 'js/pages/dashboard' + number + '.js')];
    for (const path of scripts) {
        vm.runInContext(readFileSync(join(__dirname, '..', path), 'utf8'), context, { filename: path });
    }
    return vm.runInContext(`({TemplateScreenData, TemplateDashboard, templateSample, wallHistoryPoints,
        screens: {icmp: IcmpDashboard, storage: FilesystemDashboard, interfaces: InterfaceDashboard,
            mysql: MysqlDashboard, server: ServerHealthDashboard}})`, context);
}

const { TemplateScreenData, TemplateDashboard, templateSample, wallHistoryPoints, screens } = loadTestScripts();

function describeMetrics(view, rows, selected) {
    return screens[view].prototype.describeMetrics.call({ rows }, selected);
}

test('each new screen has an independent HTML entry point, script, theme and clock', () => {
    const header = readFileSync(join(__dirname, '..', 'js/components/header.js'), 'utf8');
    const accents = new Set();
    for (const number of [5, 6, 7, 8, 9]) {
        const page = readFileSync(join(__dirname, '..', 'dashboard' + number + '.html'), 'utf8');
        const theme = readFileSync(join(__dirname, '..', 'css/dashboard' + number + '.css'), 'utf8');
        assert.ok(header.includes('href="dashboard' + number + '.html"'));
        assert.ok(page.includes('src="js/pages/dashboard' + number + '.js"'));
        assert.ok(page.includes('href="css/dashboard' + number + '.css"'));
        assert.ok(page.includes('id="dashboardRefreshTime' + number + '"'));
        assert.ok(page.includes('id="header-container"'));
        assert.ok(page.includes('src="js/components/header.js"'));
        assert.ok(page.includes('class="wall-title"'));
        assert.ok(page.includes('class="fas fa-expand"'));
        assert.ok(page.indexOf('id="wallHelp"') >= 0 && page.indexOf('id="wallHelp"') < page.indexOf('id="wallFullscreen"'));
        assert.match(page, /<dialog id="wallHelpDialog"[^>]*aria-labelledby="wallHelpTitle"/);
        assert.ok(!page.includes('id="wallRefresh"'));
        accents.add(theme.match(/--wall-accent: ([^;]+)/)[1]);
    }
    assert.equal(accents.size, 5);
});

function monitoredItem(itemid, hostid, key_, lastvalue, options = {}) {
    return {
        itemid, hostid, key_, lastvalue, templateid: '0', state: '0', delay: '1m',
        lastclock: String(now - 30), value_type: '0', hosts: [{ name: 'host-' + hostid }],
        ...options
    };
}

function templateApi(version, templates, items, origins = {}, history = {}) {
    const calls = [];
    return {
        calls,
        detectVersion: async () => version,
        async request(method, params) {
            calls.push({ method, params });
            if (method === 'template.get') return templates;
            if (method === 'trend.get') return history.trends || [];
            if (!params.itemids) return items;
            return params.itemids.flatMap(id => origins[id] ? [{ itemid: id, ...origins[id] }] : []);
        },
        async getHistoryRange(itemid, type, from, to) {
            calls.push({ method: 'history.get', params: { itemid, type, from, to } });
            return history[itemid] || [];
        }
    };
}

test('ICMP only accepts items traced to its official template, preserving failure and missing samples', async () => {
    const api = templateApi('6.0.48', [{ templateid: '10', host: 'ICMP Ping' }], [
        monitoredItem('100', '20', 'icmpping', '1', { templateid: '501' }),
        monitoredItem('101', '20', 'icmppingsec', '0.032', { templateid: '502' }),
        monitoredItem('102', '21', 'icmpping', '0', { templateid: '501' }),
        monitoredItem('103', '22', 'icmpping', '0', { templateid: '501', lastclock: '0' }),
        monitoredItem('104', '23', 'icmpping', '1'),
        monitoredItem('105', '24', 'icmpping', '1', { templateid: '504' }),
        monitoredItem('106', '25', 'icmpping.custom', '1', { templateid: '501' })
    ], {
        '501': { hostid: '12', templateid: '601' },
        '502': { hostid: '10', templateid: '0' },
        '504': { hostid: '99', templateid: '0' },
        '601': { hostid: '10', templateid: '0' }
    }, { '101': [{ clock: String(now - 90), value: '0' }, { clock: String(now - 30), value: '0.032' }] });
    const source = new TemplateScreenData(api, 'icmp');
    const rows = await source.load(now);

    assert.equal(rows.length, 3);
    assert.equal(rows[0].metrics.latency.source, 'ICMP Ping');
    assert.equal(rows[1].metrics.reachable.value, 0);
    assert.equal(rows[2].metrics.reachable.status, 'unsampled');
    assert.deepEqual(Array.from(describeMetrics('icmp', rows), card => card[1]), [3, 1, 1, 1]);
    const history = await source.history(rows[0], 'latency', now);
    assert.equal(history[0][1], null);
    assert.equal(history[1][1], 0.032);
    assert.equal(api.calls.find(call => call.method === 'history.get').params.type, 0);
});

test('legacy and dependent filesystem items share one volume and use the correct discovery API', async () => {
    for (const version of ['6.0.48', '7.0.21', '7.4.6']) {
        const field = version === '7.4.6' ? 'discoveryData' : 'itemDiscovery';
        const discover = parent => ({ [field]: { parent_itemid: parent } });
        const api = templateApi(version, [{ templateid: '10', host: 'Linux by Zabbix agent' }], [
            monitoredItem('300', '70', 'vfs.fs.size["/var/data,01",total]', '1000000000', discover('501')),
            monitoredItem('301', '70', 'vfs.fs.size["/var/data,01",pused]', '15', discover('501')),
            monitoredItem('302', '70', 'vfs.fs.dependent.size["/var/data,01",pused]', '47', discover('502')),
            monitoredItem('303', '70', 'vfs.fs.dependent.size["/var/data,01",used]', '470000000', discover('502')),
            monitoredItem('304', '70', 'vfs.fs.size[/local,total]', '9000000000', discover('505'))
        ], {
            '501': { hostid: '70', templateid: '601' },
            '502': { hostid: '10', templateid: '0' },
            '505': { hostid: '70', templateid: '0' },
            '601': { hostid: '10', templateid: '0' }
        }, {
            trends: [{ clock: String(now - 3600), value_avg: '41' }]
        });
        const source = new TemplateScreenData(api, 'storage');
        const rows = await source.load(now);
        assert.equal(rows.length, 1, version);
        assert.equal(rows[0].detail, '/var/data,01');
        assert.equal(rows[0].metrics.usage.value, 47);
        assert.equal(rows[0].metrics.total.value, 1000000000);
        assert.deepEqual(Array.from(describeMetrics('storage', rows), card => card[1]), [1, 1, 470000000, 47]);
        const query = api.calls.find(call => call.method === 'item.get').params;
        assert.deepEqual(Array.from(query[version === '7.4.6' ? 'selectDiscoveryData' : 'selectItemDiscovery']), ['parent_itemid']);
        const history = await source.history(rows[0], 'usage', now);
        assert.equal(history[0][1], 41);
        assert.equal(history[1][1], 47);
    }
});

test('Linux interface names and Windows GUIDs pair by host and exclude unsupported values from totals', async () => {
    const api = templateApi('7.4.6', [
        { templateid: '10', host: 'Linux by Zabbix agent' },
        { templateid: '11', host: 'Windows by Zabbix agent' }
    ], [
        monitoredItem('100', '30', 'net.if.out["eth0"]', '80000000', {
            discoveryData: { parent_itemid: '501' }
        }),
        monitoredItem('101', '30', 'net.if.in["eth0"]', '140000000', {
            discoveryData: { parent_itemid: '501' }
        }),
        monitoredItem('102', '31', 'net.if.in["{AABB}",errors]', '0', {
            discoveryData: { parent_itemid: '511' }, state: '1',
            tags: [{ tag: 'interface', value: 'Ethernet' }]
        }),
        monitoredItem('103', '31', 'net.if.out["{AABB}",errors]', '3', {
            discoveryData: { parent_itemid: '511' }
        })
    ], { '501': { hostid: '10' }, '511': { hostid: '11' } });
    const rows = await new TemplateScreenData(api, 'interfaces').load(now);

    assert.equal(rows.length, 2);
    assert.equal(rows[0].detail, 'eth0');
    assert.equal(rows[0].metrics.rx.value, 140000000);
    assert.equal(rows[1].detail, 'Ethernet');
    assert.equal(rows[1].metrics.rxErrors.status, 'unsupported');
    assert.deepEqual(Array.from(describeMetrics('interfaces', rows), card => card[1]), [2, 1, 1, 80000000]);
});

test('MySQL resolves stock parameters without surfacing connection details and honors heartbeat', async () => {
    const api = templateApi('7.0.21', [{ templateid: '10', host: 'MySQL by Zabbix agent 2' }], [
        monitoredItem('100', '20', 'mysql.ping["dsn","user","fixture-password"]', '1', {
            templateid: '501', lastclock: String(now - 540), preprocessing: [{ type: '20', params: '10m' }]
        }),
        monitoredItem('101', '20', 'mysql.threads_connected', '22', { templateid: '501' }),
        monitoredItem('102', '21', 'mysql.ping["dsn2","user","fixture-password"]', '1', { templateid: '501', lastclock: String(now - 900) }),
        monitoredItem('103', '20', 'mysql.queries.rate', '50', { templateid: '501', value_type: '3' })
    ], { '501': { hostid: '10' } }, { '103': [{ clock: String(now - 60), value: '49' }] });
    const source = new TemplateScreenData(api, 'mysql');
    const rows = await source.load(now);
    assert.equal(rows[0].metrics.reachable.value, 1);
    assert.equal(rows[1].metrics.reachable.status, 'stale');
    assert.ok(!JSON.stringify(rows).includes('fixture-password'));
    assert.equal((await source.history(rows[0], 'queries', now))[0][1], 49);
    assert.equal(api.calls.find(call => call.method === 'history.get').params.type, 3);
});

test('server queue, cache and process metrics stay scoped to the selected official-template host', async () => {
    const api = templateApi('7.4.6', [{ templateid: '10', host: 'Zabbix server health' }], [
        monitoredItem('100', '20', 'zabbix[queue]', '184', { templateid: '501' }),
        monitoredItem('101', '20', 'zabbix[rcache,buffer,pused]', '67', { templateid: '501' }),
        monitoredItem('102', '20', 'zabbix[process,history syncer,avg,busy]', '84', { templateid: '501' }),
        monitoredItem('103', '20', 'zabbix[queue,10m]', '12', { templateid: '501' }),
        monitoredItem('104', '21', 'zabbix[queue]', '3', { templateid: '501' }),
        monitoredItem('105', '21', 'zabbix[queue,10m]', '0', { templateid: '501' })
    ], { '501': { hostid: '10' } });
    const rows = await new TemplateScreenData(api, 'server').load(now);
    assert.deepEqual(Array.from(describeMetrics('server', rows, rows[0]), card => card[1]), [184, 12, 67, 84]);
    assert.deepEqual(Array.from(describeMetrics('server', rows, rows[1]), card => card[1]), [3, 0, null, null]);
});

test('missing templates, expired samples and chart gaps never become synthetic readings', async () => {
    const api = templateApi('7.0.21', [{ templateid: '99', host: 'Custom ICMP' }], []);
    assert.equal((await new TemplateScreenData(api, 'icmp').load(now)).length, 0);
    assert.deepEqual(api.calls.map(call => call.method), ['template.get']);
    assert.equal(templateSample(monitoredItem('1', '2', 'icmpping', '', {}), now).status, 'unsampled');
    assert.equal(templateSample(monitoredItem('1', '2', 'icmpping', '0'), now).value, 0);
    assert.equal(templateSample(monitoredItem('1', '2', 'icmpping', '1', { lastclock: String(now - 1000) }), now).status, 'stale');
    const chart = wallHistoryPoints([[0, 0], [60000, null], [120000, 3], [180000, 4], [1800000, 5]], 3600000);
    assert.equal(chart[1][1], null);
    assert.equal(chart[4][1], null);
    assert.equal(chart.at(-1)[1], 5);
});

test('a slow previous chart selection cannot overwrite the newly selected target', async () => {
    let finishFirst;
    const previous = new Promise(resolve => { finishFirst = resolve; });
    const nodes = new Map();
    const charts = [];
    const page = Object.assign(Object.create(TemplateDashboard.prototype), {
        view: 'icmp', definition: { chart: ['latency'], unit: 'ms' }, historyId: 0,
        layout: { chartScale: 1000 }, theme: { series: ['#8db7ff'], axis: '#b3c5e4', grid: '#30476c' },
        data: { history: row => row.id === 'first' ? previous : Promise.resolve([[now * 1000, 0.015]]) },
        charts: { history: { clear() {}, setOption(option) { charts.push(option); } } },
        element(name) {
            if (!nodes.has(name)) nodes.set(name, {});
            return nodes.get(name);
        }
    });
    const first = page.renderHistory({ id: 'first', name: 'First', metrics: { latency: { itemId: '1' } } });
    await page.renderHistory({ id: 'second', name: 'Second', metrics: { latency: { itemId: '2' } } });
    finishFirst([[now * 1000, 0.6]]);
    await first;
    assert.equal(charts.length, 1);
    assert.equal(charts[0].series[0].data[0][1], 15);
    assert.equal(charts[0].series[0].symbolSize(null, { dataIndex: 0 }), 5);
    assert.match(nodes.get('chartTitle').textContent, /^Second/);
});

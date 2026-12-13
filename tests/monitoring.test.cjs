const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setImmediate: nextTurn } = require('node:timers/promises');
const { test } = require('node:test');
const vm = require('node:vm');

function loadScripts(files, globals = {}) {
    const context = vm.createContext({
        atob,
        clearTimeout,
        console: { log() {}, warn() {}, error() {} },
        window: { addEventListener() {} },
        document: { addEventListener() {} },
        navigator: { languages: ['en-US'] },
        ...globals
    });
    for (const file of ['js/core/locales.js', 'js/core/i18n.js', 'js/core/api.js', ...files]) {
        vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context, { filename: file });
    }
    return context;
}

test('the overview shares one active alert query and renders the recovery time', async () => {
    const settings = { apiUrl: 'https://zabbix.invalid/api_jsonrpc.php', apiToken: btoa('test'), zabbixVersion: '7.0.21' };
    const calls = [];
    const elements = new Map();
    const recoveredAt = 1797134400;
    const context = loadScripts(['js/pages/main.js'], {
        document: {
            addEventListener() {},
            getElementById(id) {
                if (!elements.has(id)) elements.set(id, {});
                return elements.get(id);
            }
        },
        safeTranslate: (_, zh, en) => en || zh,
        Charts: {
            initTrendChart() {},
            initSeverityChart(_, data) { return data; }
        },
        fetch: async (_, request) => {
            const { method, params } = JSON.parse(request.body);
            calls.push({ method, params });
            let result = [];
            if (method === 'host.get') result = '23';
            if (method === 'problem.get') {
                result = [{ severity: '2' }];
                if (params.recent) result.push({ severity: '5' });
            }
            if (params.selectHosts) {
                result = [{ eventid: '1', r_eventid: '2', clock: recoveredAt - 60, name: 'Recovered alert', severity: '2' }];
            }
            if (params.eventids) result = [{ eventid: '2', clock: String(recoveredAt) }];
            return { ok: true, json: async () => ({ result }) };
        }
    });
    const Dashboard = vm.runInContext('ZabbixDashboard', context);
    const dashboard = Object.assign(Object.create(Dashboard.prototype), {
        getSettings: async () => settings,
        header: { updateLastRefreshTime() {} },
        charts: {}
    });
    await dashboard.loadDashboard();

    assert.equal(elements.get('hostCount').textContent, 23);
    assert.equal(elements.get('alertCount').textContent, 1);
    assert.equal(dashboard.charts.severity[0].name, 'Warning');
    assert.equal(dashboard.charts.severity[0].value, 1);
    assert.equal(dashboard.charts.severity.length, 1);
    assert.ok(elements.get('alertsList').innerHTML.includes(dashboard.formatTime(recoveredAt)));
    assert.equal(calls.length, 5);
    assert.equal(calls.filter(call => call.method === 'problem.get').length, 1);
    assert.equal(calls.find(call => call.method === 'host.get').params.countOutput, true);
});

test('parallel requests detect the API version once and use the detected authentication format', async () => {
    const calls = [];
    const context = loadScripts([], {
        fetch: async (_, request) => {
            const body = JSON.parse(request.body);
            calls.push({ body, headers: request.headers });
            return { ok: true, json: async () => ({ result: body.method === 'apiinfo.version' ? '6.0.48' : [] }) };
        }
    });
    const Api = vm.runInContext('ZabbixAPI', context);
    const api = new Api('https://zabbix.invalid/api_jsonrpc.php', 'test');
    await Promise.all([api.getAlerts(), api.getHostGroups()]);
    assert.equal(calls.filter(({ body }) => body.method === 'apiinfo.version').length, 1);
    for (const { body, headers } of calls.slice(1)) {
        assert.equal(body.auth, 'test');
        assert.equal(headers.Authorization, undefined);
    }
});

test('availability counts monitored hosts and keeps a problem in every hour it overlaps', async () => {
    const now = new Date(2026, 11, 13, 10, 30).getTime();
    const second = now / 1000;
    const hosts = [{ hostid: '1' }, { hostid: '2' }, { hostid: '3' }];
    const context = loadScripts(['js/core/base-dashboard.js', 'js/pages/dashboard4.js']);
    const { Api, Availability } = vm.runInContext('({ Api: ZabbixAPI, Availability: AvailabilityDashboard })', context);
    const api = new Api('https://zabbix.invalid/api_jsonrpc.php', 'test', '7.4.6');
    api.request = async (method, params) => {
        if (method === 'problem.get') return [{ objectid: '10', r_eventid: '0' }];
        if (method === 'trigger.get') return [{ triggerid: '10', hosts: [hosts[0], hosts[1], { hostid: '99' }] }];
        if (method === 'hostinterface.get') return [];
        if (params.eventids) return [{ eventid: '8', clock: second - 3600 }];
        if (params.selectHosts) {
            assert.ok(params.problem_time_from < params.problem_time_till);
            assert.equal(params.time_from, undefined);
            return [{ clock: second - 8 * 86400, r_eventid: '8', hosts: [hosts[0]] }];
        }
        return [];
    };
    const problemsStats = await api.getProblemsStatistics();
    const pastProblems = await api.getAlertHistory({ includeEarlierProblems: true });
    const activeProblem = { clock: second - 3 * 3600, status: '1', r_clock: null, hosts: [hosts[1]] };
    const dashboard = Object.create(Availability.prototype);
    dashboard.data = { hosts, hostGroups: [], problemsStats, alertHistory: [...pastProblems, activeProblem] };
    const cards = {};
    dashboard.setCardValue = (name, value) => { cards[name] = value; };
    dashboard.updateDataCards();

    assert.equal(cards['card-availability'], '33.3%');
    assert.deepEqual(Array.from(dashboard.getAvailabilityTrend(now).slice(-5), point => point.rate),
        [66.7, 33.3, 33.3, 33.3, 66.7]);
    dashboard.data.hosts = [];
    assert.equal(dashboard.getAvailabilityTrend(now).at(-1).rate, null);
});

test('a recovery without a readable event does not get a fabricated time or active status', async () => {
    const context = loadScripts([]);
    const Api = vm.runInContext('ZabbixAPI', context);
    const api = new Api('https://zabbix.invalid/api_jsonrpc.php', 'test');
    api.request = async (_, params) => params.eventids ? [] : [{ r_eventid: '2', clock: '1797134400' }];
    const [event] = await api.getAlertHistory();
    assert.equal(event.status, '0');
    assert.equal(event.r_clock, null);
    assert.equal(event.duration, null);
});

test('CPU and memory keep the full 24-hour range, item types and missing buckets', async () => {
    const now = Date.UTC(2026, 11, 13, 10, 30) / 1000;
    const start = now - 86400;
    const emptyBucket = now - 3600;
    const context = loadScripts(['js/core/base-dashboard.js', 'js/pages/dashboard2.js'], {
        Date: class extends Date { static now() { return now * 1000; } }
    });
    const { Api, Resource } = vm.runInContext('({ Api: ZabbixAPI, Resource: ResourceMonitoringDashboard })', context);
    const api = new Api('https://zabbix.invalid/api_jsonrpc.php', 'test');
    const calls = [];
    api.request = async (method, params) => {
        assert.equal(method, 'history.get');
        assert.equal(params.history, params.itemids === 'cpu' ? 3 : 0);
        calls.push(params);
        const rows = [];
        for (let time = params.time_from; time <= params.time_till; time++) {
            if (time % 30 !== 0 || (time >= emptyBucket && time < emptyBucket + 900)) continue;
            rows.push({ clock: String(time), value: time % 60 === 0 ? '30' : '50' });
            if (rows.length === params.limit) break;
        }
        return rows;
    };
    const dashboard = Object.assign(Object.create(Resource.prototype), { api });
    const host = { hostid: '1' };
    const cpu = await dashboard.getHostCpuHistory(host, 24, [{ itemid: 'cpu', value_type: '3' }]);
    const memory = await dashboard.getHostMemoryHistory(host, 24, [{ itemid: 'memory', value_type: '0' }]);
    for (const history of [cpu, memory]) {
        assert.equal(history[0].time, start * 1000);
        assert.equal(history[0].value, 40);
        assert.equal(history.at(-1).time, now * 1000);
        assert.equal(history.at(-1).value, 30);
        assert.equal(history.find(point => point.time === emptyBucket * 1000).value, null);
    }
    assert.ok(calls.filter(params => params.itemids === 'cpu').length > 1);
});

test('CMDB commits the latest search, including when a previous page is still loading', async () => {
    const inputs = { searchInput: { value: '' } };
    const context = loadScripts(['js/pages/cmdb.js'], {
        document: { addEventListener() {}, getElementById: id => inputs[id] }
    });
    const Page = vm.runInContext('CMDBPage', context);
    let finishOldPage;
    const oldPage = new Promise(resolve => { finishOldPage = resolve; });
    const searches = [];
    const api = { zabbixVersion: '7.0.21', getHostGroups: async () => [] };
    const page = Object.assign(Object.create(Page.prototype), {
        requestId: 0, currentPage: 1, pageSize: 1,
        getApi: async () => api,
        getFilteredHostIds: async (_, search) => {
            searches.push(search);
            return search ? ['matching-host'] : ['old-first', 'old-second'];
        },
        getPageHostsWithItems: async (_, ids) => ids[0] === 'old-second' ? oldPage : ids,
        computeGlobalStats: async (_, ids) => ({ count: ids.length }),
        showTableLoading() {}, renderTable() {}, renderPagination() {},
        updateGroupFilter() {}, updateStats() {}, updateLastRefreshTime() {}
    });
    await page.loadData();
    page.currentPage = 2;
    const pagination = page.onPageChange();
    await nextTurn();

    inputs.searchInput.value = 'matching';
    page.currentPage = 1;
    await page.loadData();
    finishOldPage(['old-second']);
    await pagination;

    assert.equal(page.currentPage, 1);
    assert.equal(page.totalCount, 1);
    assert.equal(page.pageHosts[0], 'matching-host');
    assert.deepEqual(searches, ['', 'matching']);
});

test('a late CMDB search cannot overwrite the newer result or its totals', async () => {
    const input = { value: 'first' };
    const context = loadScripts(['js/pages/cmdb.js'], {
        document: { addEventListener() {}, getElementById: id => id === 'searchInput' ? input : null }
    });
    const Page = vm.runInContext('CMDBPage', context);
    let finishFirstSearch;
    const firstSearch = new Promise(resolve => { finishFirstSearch = resolve; });
    const api = { zabbixVersion: '7.0.21', getHostGroups: async () => [] };
    const page = Object.assign(Object.create(Page.prototype), {
        requestId: 0, currentPage: 1, pageSize: 20,
        getApi: async () => api,
        getFilteredHostIds: async (_, search) => search === 'first' ? firstSearch : ['new'],
        getPageHostsWithItems: async (_, ids) => ids,
        computeGlobalStats: async (_, ids) => ({ count: ids.length }),
        showTableLoading() {}, renderTable() {}, renderPagination() {},
        updateGroupFilter() {}, updateStats() {}, updateLastRefreshTime() {}
    });
    const first = page.loadData();
    await nextTurn();
    input.value = 'second';
    await page.loadData();
    finishFirstSearch(['old-1', 'old-2']);
    await first;

    assert.equal(page.pageHosts[0], 'new');
    assert.equal(page.totalCount, 1);
    assert.equal(page.globalStats.count, 1);
});

test('CMDB replaces the API client when the token changes at the same URL', async () => {
    const context = loadScripts(['js/pages/cmdb.js']);
    const Page = vm.runInContext('CMDBPage', context);
    const settings = { apiUrl: 'https://zabbix.invalid/api_jsonrpc.php', apiToken: btoa('old') };
    const page = Object.assign(Object.create(Page.prototype), { requestId: 0, getSettings: async () => settings });
    const original = await page.getApi();
    original.zabbixVersion = '7.4.6';
    assert.equal(await page.getApi(), original);

    settings.apiToken = btoa('new');
    const updated = await page.getApi();
    assert.notEqual(updated, original);
    assert.equal(updated.token, 'new');
    assert.equal(updated.zabbixVersion, null);
});

test('CMDB merges and deduplicates host and inherited tag options, including empty values', async () => {
    const context = loadScripts(['js/pages/cmdb.js']);
    const Page = vm.runInContext('CMDBPage', context);
    const page = Object.create(Page.prototype);
    const key = 'env:site';
    const value = 'prod="east"';
    const tag = { tag: key, value };
    const api = {
        request: async (method, params) => {
            assert.equal(method, 'host.get');
            assert.deepEqual([...params.selectTags], ['tag', 'value']);
            assert.deepEqual([...params.selectInheritedTags], ['tag', 'value']);
            return [{ tags: [tag, { tag: 'backup', value: '' }], inheritedTags: [tag] },
                { inheritedTags: [{ tag: 'target', value: 'linux' }, { tag: 'target', value: 'linux ' }] }];
        }
    };

    const options = new Map(await page.getHostTagOptions(api));
    assert.equal(options.size, 4);
    assert.equal(options.get(JSON.stringify(['backup', ''])), 'backup (empty value)');
    assert.equal(options.get(JSON.stringify([key, value])), `${key}: ${value}`);
    assert.equal(options.get(JSON.stringify(['target', 'linux'])), 'target: linux');
    assert.equal(options.get(JSON.stringify(['target', 'linux '])), 'target: "linux "');
});

test('CMDB matches exact tag pairs in name and IP search results alongside group and interface filters', async () => {
    const context = loadScripts(['js/pages/cmdb.js']);
    const Page = vm.runInContext('CMDBPage', context);
    const page = Object.create(Page.prototype);
    const calls = [];
    const api = {
        request: async (method, params) => {
            calls.push({ method, params });
            if (method === 'hostinterface.get') {
                return ['ip-host', 'name-host', 'similar-host'].map(hostid => ({ hostid }));
            }
            if (params.search) {
                return [{ hostid: 'name-host', interfaces: [{ type: '2' }], tags: [{ tag: 'backup', value: '' }] }];
            }
            return [
                { hostid: 'ip-host', interfaces: [{ type: 1 }], inheritedTags: [{ tag: 'backup', value: '' }] },
                { hostid: 'similar-host', interfaces: [{ type: '1' }], tags: [{ tag: 'backup', value: 'daily' }] }
            ];
        }
    };

    const ids = await page.getFilteredHostIds(api, 'matching', '5', 'agent', JSON.stringify(['backup', '']));
    assert.deepEqual([...ids], ['ip-host']);
    assert.equal(calls.length, 3);
    for (const { params } of calls.filter(call => call.method === 'host.get')) {
        assert.deepEqual([...params.groupids], ['5']);
        assert.deepEqual([...params.selectInterfaces], ['type']);
        assert.deepEqual([...params.selectTags], ['tag', 'value']);
        assert.deepEqual([...params.selectInheritedTags], ['tag', 'value']);
        assert.equal(params.tags, undefined);
    }
    assert.deepEqual([...calls[2].params.hostids], ['ip-host', 'similar-host']);
});

test('CMDB keeps tag name and value on the same pair and distinguishes case and whitespace', async () => {
    const context = loadScripts(['js/pages/cmdb.js']);
    const Page = vm.runInContext('CMDBPage', context);
    const page = Object.create(Page.prototype);
    const api = {
        request: async () => [
            { hostid: 'direct', tags: [{ tag: 'env', value: 'prod' }] },
            { hostid: 'inherited', inheritedTags: [{ tag: 'env', value: 'prod' }] },
            { hostid: 'similar', tags: [{ tag: 'env', value: 'prod-east' }] },
            { hostid: 'different-case', tags: [{ tag: 'Env', value: 'prod' }, { tag: 'env', value: 'Prod' }] },
            { hostid: 'trailing-space', inheritedTags: [{ tag: 'env', value: 'prod ' }] },
            { hostid: 'split', tags: [{ tag: 'env', value: 'dev' }], inheritedTags: [{ tag: 'region', value: 'prod' }] },
            { hostid: 'untagged' }
        ]
    };

    const ids = await page.getFilteredHostIds(api, '', '', '', JSON.stringify(['env', 'prod']));
    assert.deepEqual([...ids], ['direct', 'inherited']);
});

test('CMDB group totals count each group once across all matching hosts', async () => {
    const context = loadScripts(['js/pages/cmdb.js']);
    const Page = vm.runInContext('CMDBPage', context);
    const page = Object.create(Page.prototype);
    const groups = [{ groupid: '1' }, { groupid: '2' }];

    for (const [version, parameter, field] of [[6, 'selectGroups', 'groups'], [7, 'selectHostGroups', 'hostgroups']]) {
        let hostParams;
        const api = {
            getMajorVersion: () => version,
            request: async (method, params) => {
                if (method !== 'host.get') return [];
                hostParams = params;
                return [{ hostid: 'one', [field]: groups }, { hostid: 'two', [field]: [groups[0]] }];
            }
        };

        const stats = await page.computeGlobalStats(api, ['one', 'two']);
        assert.deepEqual([...hostParams.hostids], ['one', 'two']);
        assert.deepEqual([...hostParams[parameter]], ['groupid']);
        assert.equal(stats.totalGroups, 2);
        assert.equal((await page.computeGlobalStats(api, [])).totalGroups, 0);
    }
});

const OS_TEMPLATES = [
    'Linux by Zabbix agent', 'Linux by Zabbix agent active',
    'Windows by Zabbix agent', 'Windows by Zabbix agent active'
];

const TEMPLATE_SCREENS = {
    icmp: {
        templates: ['ICMP Ping'],
        keys: ['icmpping'],
        sources: [
            ['reachability', 'icmpping'], ['loss', 'icmppingloss'], ['latency', 'icmppingsec']
        ],
        chart: ['latency'],
        unit: 'ms'
    },
    storage: {
        templates: [...OS_TEMPLATES, 'Linux filesystems by Zabbix agent', 'Windows filesystems by Zabbix agent'],
        keys: ['vfs.fs.size[', 'vfs.fs.dependent.size['],
        sources: [
            ['capacity', 'vfs.fs.size[volume,total]', 'vfs.fs.dependent.size[volume,total]'],
            ['used', 'vfs.fs.size[volume,used]', 'vfs.fs.dependent.size[volume,used]'],
            ['usage', 'vfs.fs.size[volume,pused]', 'vfs.fs.dependent.size[volume,pused]']
        ],
        chart: ['usage'],
        unit: '%',
        historyHours: 168
    },
    interfaces: {
        templates: OS_TEMPLATES,
        keys: ['net.if.in[', 'net.if.out['],
        sources: [
            ['rx', 'net.if.in[interface]'], ['tx', 'net.if.out[interface]'],
            ['rxErrors', 'net.if.in[interface,errors]'], ['txErrors', 'net.if.out[interface,errors]']
        ],
        chart: ['tx', 'rx'],
        unit: 'Gb/s'
    },
    mysql: {
        templates: [
            'MySQL by Zabbix agent', 'MySQL by Zabbix agent active',
            'MySQL by Zabbix agent 2', 'MySQL by Zabbix agent 2 active'
        ],
        keys: ['mysql.ping', 'mysql.queries.rate', 'mysql.slow_queries.rate', 'mysql.threads_', 'mysql.uptime'],
        sources: [
            ['reachability', 'mysql.ping[…]'], ['queries', 'mysql.queries.rate'],
            ['slow', 'mysql.slow_queries.rate'], ['connections', 'mysql.threads_connected'],
            ['running', 'mysql.threads_running'], ['uptime', 'mysql.uptime']
        ],
        chart: ['queries'],
        unit: 'queriesUnit'
    },
    server: {
        templates: ['Zabbix server health'],
        keys: ['zabbix[queue', 'zabbix[rcache,buffer,pused]', 'zabbix[process,', 'zabbix[preprocessing_queue]'],
        sources: [
            ['queue', 'zabbix[queue]'], ['queueLong', 'zabbix[queue,10m]'],
            ['processes', 'zabbix[process,process name,avg,busy]'],
            ['cache', 'zabbix[rcache,buffer,pused]'], ['preprocessing', 'zabbix[preprocessing_queue]']
        ],
        chart: ['queue', 'queueLong'],
        unit: 'itemsUnit'
    }
};

const SINGLE_ITEM_METRICS = {
    icmp: { icmpping: 'reachable', icmppingloss: 'loss', icmppingsec: 'latency' },
    mysql: {
        'mysql.ping': 'reachable',
        'mysql.queries.rate': 'queries',
        'mysql.slow_queries.rate': 'slow',
        'mysql.threads_connected': 'connections',
        'mysql.threads_running': 'running',
        'mysql.uptime': 'uptime'
    },
    server: {
        'zabbix[queue]': 'queue',
        'zabbix[queue,10m]': 'queueLong',
        'zabbix[rcache,buffer,pused]': 'cache',
        'zabbix[preprocessing_queue]': 'preprocessing'
    }
};

function matchTemplateMetric(view, key) {
    const exactKey = view === 'mysql' && key.startsWith('mysql.ping[') ? 'mysql.ping' : key;
    const metric = SINGLE_ITEM_METRICS[view]?.[exactKey];
    if (metric) return { metric, entity: '', priority: 0 };

    if (view === 'storage') {
        const match = /^vfs\.fs\.(dependent\.)?size\[(.+),(total|used|pused)\]$/.exec(key);
        if (match) {
            return {
                metric: match[3] === 'pused' ? 'usage' : match[3],
                entity: unquoteItemParameter(match[2]),
                priority: match[1] ? 1 : 0
            };
        }
    }
    if (view === 'interfaces') {
        const match = /^net\.if\.(in|out)\[("(?:\\.|[^"])*"|[^,\]]+)(?:,(bytes|errors))?\]$/.exec(key);
        if (match) {
            const direction = match[1] === 'in' ? 'rx' : 'tx';
            return {
                metric: match[3] === 'errors' ? direction + 'Errors' : direction,
                entity: unquoteItemParameter(match[2]),
                priority: 0
            };
        }
    }
    if (view === 'server') {
        const match = /^zabbix\[process,([^,\]]+),avg,busy\]$/.exec(key);
        if (match) return { metric: 'process:' + match[1], entity: '', priority: 0 };
    }
    return null;
}

function unquoteItemParameter(value) {
    return value.trim().replace(/^"(.*)"$/, '$1').replace(/\\"/g, '"');
}

function secondsInInterval(value) {
    const parts = String(value ?? '').match(/^(\d+)([smhdw])?$/);
    if (!parts) return 0;
    const multiplier = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
    return Number(parts[1]) * (multiplier[parts[2]] || 1);
}

function templateSample(item, now) {
    if (!item) return { value: null, status: 'missing' };
    const sampleTime = Number(item.lastclock);
    if (Number(item.state) === 1) return { value: null, status: 'unsupported' };
    const value = item.lastvalue == null || String(item.lastvalue).trim() === '' ? NaN : Number(item.lastvalue);
    if (!(sampleTime > 0) || !Number.isFinite(value)) return { value: null, status: 'unsampled' };

    const interval = secondsInInterval(item.delay);
    const preprocessing = item.preprocessing || [];
    const heartbeat = Math.max(0, ...preprocessing.filter(step => Number(step.type) === 20)
        .map(step => secondsInInterval(step.params)));
    const discardsUnchanged = preprocessing.some(step => Number(step.type) === 19);
    const tolerance = Math.max(interval * 3, heartbeat + Math.max(interval * 2, 60), 300);
    // Dependent items can have no interval of their own. Their sample age is still shown.
    if (!discardsUnchanged && (interval || heartbeat) && now - sampleTime > tolerance) {
        return { value: null, status: 'stale', time: sampleTime };
    }
    return { value, status: 'ready', time: sampleTime };
}

class TemplateScreenData {
    constructor(api, view) {
        this.api = api;
        this.view = view;
        this.definition = TEMPLATE_SCREENS[view];
    }

    async load(now = Math.floor(Date.now() / 1000)) {
        const version = await this.api.detectVersion();
        const [major, minor] = version.split('.').map(Number);
        const discoveryField = major > 7 || (major === 7 && minor >= 4) ? 'DiscoveryData' : 'ItemDiscovery';
        const discoveryView = this.view === 'storage' || this.view === 'interfaces';
        const templates = await this.api.request('template.get', {
            output: ['templateid', 'host'], filter: { host: this.definition.templates }
        });
        const officialNames = new Set(this.definition.templates);
        const roots = new Map(templates.filter(row => officialNames.has(row.host))
            .map(row => [String(row.templateid), row.host]));
        if (!roots.size) return [];

        const items = await this.api.request('item.get', {
            monitored: true,
            output: ['itemid', 'hostid', 'templateid', 'key_', 'name', 'lastvalue', 'lastclock', 'value_type', 'state', 'delay'],
            search: { key_: this.definition.keys },
            startSearch: true,
            searchByAny: true,
            selectHosts: ['hostid', 'name', 'host'],
            selectPreprocessing: ['type', 'params'],
            ...(discoveryView ? {
                ['select' + discoveryField]: ['parent_itemid'],
                selectTags: ['tag', 'value']
            } : {})
        });

        const candidates = [];
        const parentIds = { 'item.get': new Set(), 'itemprototype.get': new Set() };
        for (const item of items) {
            const match = matchTemplateMetric(this.view, item.key_);
            if (!match) continue;
            const prototypeId = item.discoveryData?.parent_itemid ?? item.itemDiscovery?.parent_itemid;
            const method = prototypeId ? 'itemprototype.get' : 'item.get';
            const parent = String(prototypeId || item.templateid || '0');
            if (parent === '0') continue;
            candidates.push({ item, match, method, parent });
            parentIds[method].add(parent);
        }

        const origins = new Map(await Promise.all(Object.entries(parentIds).map(async ([method, ids]) => [
            method, await this.loadOrigins(method, ids, roots)
        ])));

        const entities = new Map();
        for (const { item, match, method, parent } of candidates) {
            const source = this.findOrigin(origins.get(method), parent, roots);
            if (!source) continue;

            const id = JSON.stringify([item.hostid, match.entity]);
            if (!entities.has(id)) {
                const host = item.hosts?.[0];
                const interfaceName = item.tags?.find(tag => tag.tag === 'interface')?.value;
                entities.set(id, {
                    id, name: host?.name || host?.host || item.hostid,
                    detail: this.view === 'interfaces' ? interfaceName || match.entity : match.entity,
                    metrics: {}
                });
            }

            const record = entities.get(id);
            const current = record.metrics[match.metric];
            const sample = templateSample(item, now);
            // When both generations exist, use the newer key only if it has usable data.
            if (current && (current.value !== null ? sample.value === null || current.priority >= match.priority :
                sample.value === null && current.priority >= match.priority)) continue;
            record.metrics[match.metric] = {
                ...sample, priority: match.priority, itemId: item.itemid,
                type: Number(item.value_type), source
            };
        }
        return [...entities.values()];
    }

    async loadOrigins(method, ids, roots) {
        const origins = new Map();
        const visited = new Set();
        let pending = [...ids];
        while (pending.length) {
            pending.forEach(id => visited.add(id));
            const next = new Set();
            // Keep request bodies bounded on installations with many discovered volumes or interfaces.
            for (let offset = 0; offset < pending.length; offset += 500) {
                const rows = await this.api.request(method, {
                    itemids: pending.slice(offset, offset + 500), output: ['itemid', 'hostid', 'templateid']
                });
                for (const row of rows) {
                    origins.set(String(row.itemid), row);
                    const parent = String(row.templateid || '0');
                    if (!roots.has(String(row.hostid)) && parent !== '0' && !visited.has(parent)) next.add(parent);
                }
            }
            pending = [...next];
        }
        return origins;
    }

    findOrigin(origins, id, roots) {
        const visited = new Set();
        while (id !== '0' && !visited.has(id)) {
            visited.add(id);
            const row = origins.get(id);
            if (!row) return null;
            const source = roots.get(String(row.hostid));
            if (source) return source;
            id = String(row.templateid || '0');
        }
        return null;
    }

    async history(entity, metric, now = Math.floor(Date.now() / 1000)) {
        const item = entity?.metrics[metric];
        if (!item || ![0, 3].includes(item.type)) return [];
        const hours = this.definition.historyHours || 1;
        const from = now - hours * 3600;
        if (this.view === 'storage') {
            const trends = await this.api.request('trend.get', {
                itemids: [item.itemId], output: ['clock', 'value_avg'], time_from: from, time_till: now
            }).catch(() => []);
            if (trends.length) {
                const result = trends.map(row => [Number(row.clock) * 1000, Number(row.value_avg)])
                    .sort((a, b) => a[0] - b[0]);
                if (item.value != null && item.time * 1000 > result.at(-1)[0]) {
                    result.push([item.time * 1000, item.value]);
                }
                return result;
            }
        }
        const rows = await this.api.getHistoryRange(item.itemId, item.type, from, now);
        return rows.map(row => {
            const value = Number(row.value);
            return [Number(row.clock) * 1000, metric === 'latency' && value === 0 ? null : value];
        });
    }
}

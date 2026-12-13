function wallText(key, values) {
    return i18n.t('templateDashboard.' + key, values);
}

function readMetric(entity, key) {
    return entity?.metrics[key]?.value ?? null;
}

function probeCards(entities, countLabel) {
    const probes = entities.map(row => readMetric(row, 'reachable')).filter(value => value !== null);
    return [
        [countLabel, entities.length, 'count'],
        ['success', probes.filter(value => value === 1).length, 'count', 'good'],
        ['failure', probes.filter(value => value === 0).length, 'count', 'risk'],
        ['noValid', entities.length - probes.length, 'count', 'unknown']
    ];
}

function wallNumber(value, format = 'count') {
    if (value == null || !Number.isFinite(value)) return '—';

    const number = (value, digits = 1) => new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: digits }).format(value);
    if (format === 'percent') return number(value) + '%';
    if (format === 'milliseconds') return number(value * 1000) + ' ms';
    if (format === 'uptime') {
        const days = Math.floor(value / 86400);
        const hours = Math.floor(value / 3600) % 24;
        return wallText('duration', { days: number(days, 0), hours: number(hours, 0) });
    }
    if (format === 'bytes' || format === 'bits') {
        const units = format === 'bytes' ? ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] : ['b/s', 'Kb/s', 'Mb/s', 'Gb/s', 'Tb/s', 'Pb/s'];
        let index = 0;
        while (value >= 1000 && index < units.length - 1) {
            value /= 1000;
            index++;
        }
        return number(value, 2) + ' ' + units[index];
    }
    return number(value, format === 'count' ? 0 : 2);
}

// Place gaps in long holes while preserving real zero samples.
function wallHistoryPoints(rows, windowMs) {
    const ordered = rows.filter(([time, value]) => Number.isFinite(time) && (value === null || Number.isFinite(value)))
        .sort((first, second) => first[0] - second[0]);
    const intervals = ordered.slice(1).map(([time], i) => time - ordered[i][0]).filter(value => value > 0)
        .sort((a, b) => a - b);
    const typicalInterval = intervals[Math.floor(intervals.length / 2)] || 0;
    const gap = Math.max(60000, Math.min(typicalInterval * 3, windowMs / 4));
    return ordered.flatMap((point, index) => index && point[0] - ordered[index - 1][0] > gap
        ? [[ordered[index - 1][0] + gap, null], point]
        : [point]);
}

class TemplateDashboard extends BaseDashboard {
    constructor(view, layout) {
        super();
        this.view = view;
        this.definition = TEMPLATE_SCREENS[view];
        this.layout = layout;
        this.root = this.element('wall');
        this.target = this.element('target');
        this.rows = [];
        this.loadId = 0;
        this.historyId = 0;
        this.onStorageChange = (changes, area) => {
            if (area !== 'sync') return;
            if (changes.refreshInterval) this.startAutoRefresh();
            if (changes.apiUrl || changes.apiToken) {
                this.api = null;
                this.element('content').hidden = true;
                this.showRefreshTime();
                this.historyId++;
                this.refresh(true);
            }
        };
    }

    element(name) {
        if (name === 'wall') return document.getElementById('templateWall');
        return document.getElementById('wall' + name[0].toUpperCase() + name.slice(1));
    }

    async initialize() {
        const title = i18n.t('templateScreens.' + this.view);
        document.title = title + ' · Zabbix Dashboard';
        this.element('title').textContent = title;
        this.element('targetLabel').textContent = wallText('target');
        this.element('updatedLabel').textContent = wallText('update');
        this.showRefreshTime();
        const styles = getComputedStyle(this.root);
        this.theme = {
            series: [styles.getPropertyValue('--wall-accent').trim(), styles.getPropertyValue('--wall-series-alt').trim()],
            axis: styles.getPropertyValue('--wall-muted').trim(),
            grid: styles.getPropertyValue('--wall-line').trim()
        };
        this.target.addEventListener('change', () => this.renderSelection());
        this.initializeHelp(title);

        const fullscreen = this.element('fullscreen');
        fullscreen.hidden = !document.fullscreenEnabled;
        const updateFullscreenIcon = () => {
            const active = document.fullscreenElement === this.root;
            const label = wallText(active ? 'exitFullscreen' : 'fullscreen');
            fullscreen.querySelector('i').className = active ? 'fas fa-compress' : 'fas fa-expand';
            fullscreen.title = label;
            fullscreen.setAttribute('aria-label', label);
        };
        updateFullscreenIcon();
        fullscreen.addEventListener('click', async () => {
            try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await this.root.requestFullscreen();
            } catch (error) {
                console.warn('Unable to change fullscreen mode:', error);
            }
        });
        document.addEventListener('fullscreenchange', updateFullscreenIcon);
        this.resizeObserver = new ResizeObserver(() => this.charts.history?.resize());
        this.resizeObserver.observe(this.element('chart'));
        chrome.storage.onChanged.addListener(this.onStorageChange);
        this.startAutoRefresh();
        await this.refresh();
    }

    initializeHelp(title) {
        const button = this.element('help');
        const close = this.element('helpClose');
        const dialog = this.element('helpDialog');
        button.title = wallText('help');
        button.setAttribute('aria-label', button.title);
        close.title = wallText('helpClose');
        close.setAttribute('aria-label', close.title);
        this.element('helpTitle').textContent = title + ' · ' + wallText('help');
        this.element('helpTemplatesTitle').textContent = wallText('helpTemplates');
        this.element('sourcesTitle').textContent = wallText('sources');
        this.element('sourcesHint').textContent = wallText('sourceHint');

        const templates = this.definition.templates.map(template => {
            const item = document.createElement('li');
            item.textContent = template;
            return item;
        });
        this.element('helpTemplates').replaceChildren(...templates);

        const sources = this.element('sources');
        for (const [label, ...keys] of this.definition.sources) {
            const terms = document.createElement('dt');
            terms.textContent = wallText(label);
            const description = document.createElement('dd');
            for (const key of keys) {
                const code = document.createElement('code');
                code.textContent = key;
                description.append(code);
            }
            sources.append(terms, description);
        }

        button.addEventListener('click', () => dialog.showModal());
    }

    startAutoRefresh() {
        return super.startAutoRefresh(() => {
            if (!document.hidden) this.refresh();
        });
    }

    status(key, error = false) {
        const element = this.element('status');
        element.hidden = !key;
        element.textContent = key ? wallText(key) : '';
        element.classList.toggle('wall-status-error', error);
    }

    showRefreshTime(date) {
        const time = date ? date.toLocaleTimeString(i18n.locale, { hour12: false }) : '—';
        const updated = this.element('updated');
        updated.textContent = time;
        if (date) updated.dateTime = date.toISOString();
        else updated.removeAttribute('datetime');

        const headerTime = document.getElementById('lastRefreshTime');
        if (headerTime) headerTime.textContent = i18n.t('settings.messages.lastRefresh', { time });
    }

    async refresh(reset = false) {
        if (this.loading && !reset) return;
        const id = ++this.loadId;
        this.loading = true;
        if (this.element('content').hidden) this.status('loading');

        try {
            const settings = await this.getSettings();
            if (id !== this.loadId) return;
            if (!settings.apiUrl || !settings.apiToken) {
                this.element('content').hidden = true;
                this.status('unconfigured');
                return;
            }

            const token = atob(settings.apiToken);
            if (!this.api || this.api.url !== settings.apiUrl || this.api.token !== token) {
                this.api = new ZabbixAPI(settings.apiUrl, token);
                this.data = new TemplateScreenData(this.api, this.view);
                this.historyCache = null;
            }

            const rows = await this.data.load();
            if (id !== this.loadId) return;
            this.rows = this.sortRows(rows);
            this.element('content').hidden = !this.rows.length;
            this.status(this.rows.length ? null : 'noItems');
            this.showRefreshTime(new Date());
            if (!this.rows.length) {
                this.historyId++;
                this.historyCache = null;
                return;
            }

            const previous = this.target.value;
            const options = this.rows.map(row => new Option(this.targetName(row), row.id));
            this.target.replaceChildren(...options);
            const previousRow = this.rows.find(row => row.id === previous);
            const firstWithHistory = this.rows.find(row => this.definition.chart.some(metric => readMetric(row, metric) !== null));
            this.target.value = (previousRow || firstWithHistory || this.rows[0]).id;
            this.renderSelection();
        } catch (error) {
            if (id === this.loadId) this.status('loadFailed', true);
            console.error('Template dashboard refresh failed:', error);
        } finally {
            if (id === this.loadId) this.loading = false;
        }
    }

    sortRows(rows) {
        const { sortMetric, ascending } = this.layout;
        return rows.sort((a, b) => {
            const first = readMetric(a, sortMetric);
            const second = readMetric(b, sortMetric);
            if (first !== second) {
                if (first === null) return 1;
                if (second === null) return -1;
                return ascending ? first - second : second - first;
            }
            return this.targetName(a).localeCompare(this.targetName(b), i18n.locale);
        });
    }

    targetName(row) {
        return row.detail ? row.name + ' · ' + row.detail : row.name;
    }

    renderSelection() {
        const row = this.rows.find(row => row.id === this.target.value);
        if (!row) return;
        this.renderCards(row);
        this.renderInventory(row);
        this.renderInsight(row);
        this.renderHistory(row);
    }

    renderCards(selected) {
        const cards = this.describeMetrics(selected).map(([key, value, unit, tone]) => {
            const box = document.createElement('div');
            box.className = 'wall-stat';
            const label = document.createElement('dt');
            const output = document.createElement('dd');
            label.textContent = wallText(key);
            output.textContent = wallNumber(value, unit);
            if (value === null) output.className = 'wall-unknown';
            else if (tone && (value > 0 || tone === 'good')) output.className = 'wall-' + tone;
            box.append(label, output);
            return box;
        });
        this.element('metrics').replaceChildren(...cards);
    }

    inventoryCell(row, metric, format) {
        if (!metric) return this.targetName(row);
        const sample = row.metrics[metric];
        if (format === 'state' || format === 'probe') {
            return wallText(sample?.status === 'ready' && format === 'probe'
                ? (sample.value === 1 ? 'success' : 'failure')
                : sample?.status || 'missing');
        }
        return wallNumber(sample?.value, format);
    }

    renderInventory(selected) {
        const spec = this.layout;
        this.element('tableTitle').textContent = wallText(spec.title);
        const limit = 12;
        let rows = this.rows.slice(0, limit);
        this.element('tableHint').textContent = this.rows.length > limit
            ? wallText('shown', { shown: limit, total: this.rows.length }) : '';
        if (!rows.includes(selected)) rows = [...rows.slice(0, limit - 1), selected];
        this.renderTable('table', spec.columns.map(column => column[0]),
            rows.map(row => spec.columns.map(([, metric, format]) => this.inventoryCell(row, metric, format))),
            rows.findIndex(row => row.id === selected.id));
    }

    renderTable(container, headers, rows, selected = -1) {
        const table = document.createElement('table');
        const head = table.createTHead().insertRow();
        for (const label of headers) {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = wallText(label);
            head.append(th);
        }
        const body = table.createTBody();
        rows.forEach((values, index) => {
            const row = body.insertRow();
            if (index === selected) row.dataset.selected = 'true';
            values.forEach(value => { row.insertCell().textContent = value; });
        });
        const element = this.element(container);
        element.classList.add('wall-table-scroll');
        element.replaceChildren(table);
    }

    bars(title, values, format, scale = 100) {
        this.element('insightTitle').textContent = wallText(title);
        const list = document.createElement('ul');
        list.className = 'wall-bars';
        for (const [label, value] of values) {
            const item = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = label;
            const track = document.createElement('span');
            track.className = 'wall-bar';
            track.setAttribute('aria-hidden', 'true');
            const fill = document.createElement('i');
            fill.style.width = Math.max(0, Math.min(100, value / scale * 100)) + '%';
            fill.style.color = 'var(--wall-accent)';
            track.append(fill);
            const number = document.createElement('span');
            number.textContent = wallNumber(value, format);
            item.append(name, track, number);
            list.append(item);
        }
        if (!values.length) list.textContent = wallText('noValid');
        this.element('insight').replaceChildren(list);
    }

    async renderHistory(row) {
        const id = ++this.historyId;
        const metrics = this.definition.chart;
        const windowMs = (this.definition.historyHours || 1) * 3600000;
        const now = Date.now();
        const metricLabel = this.layout.chartLabel || metrics[0];
        this.element('chartTitle').textContent = this.targetName(row) + ' · ' + wallText(metricLabel);
        this.element('chartRange').textContent = wallText(this.definition.historyHours === 168 ? 'recentWeek' : 'recentHour') + ' · ' + wallText(this.definition.unit);
        const note = this.element('chartNote');
        const cacheKey = JSON.stringify([row.id, ...metrics.map(metric => row.metrics[metric]?.itemId)]);
        let request = this.historyCache;
        const cached = request?.key === cacheKey && (request.completedAt == null || now - request.completedAt < 30000);
        if (!this.charts.history) this.charts.history = echarts.init(this.element('chart'));
        const chart = this.charts.history;
        if (!cached) {
            chart.clear();
            note.hidden = false;
            note.textContent = wallText('chartLoading');
            request = {
                key: cacheKey,
                completedAt: null,
                promise: Promise.all(metrics.map(metric => this.data.history(row, metric, Math.floor(now / 1000))))
            };
            this.historyCache = request;
        }

        try {
            const histories = await request.promise;
            request.completedAt ??= Date.now();
            if (id !== this.historyId) return;

            const series = histories.flatMap((history, index) => {
                const scale = this.layout.chartScale ?? 1;
                const values = wallHistoryPoints(history, windowMs);
                const measured = values.filter(([, value]) => value !== null).length;
                return measured ? [{
                    name: wallText(metrics[index]), type: 'line', showSymbol: true,
                    symbolSize: (_, { dataIndex }) => values[dataIndex]?.[1] != null &&
                        values[dataIndex - 1]?.[1] == null && values[dataIndex + 1]?.[1] == null ? 5 : 0,
                    connectNulls: false, data: values.map(([time, value]) => [time, value === null ? null : value * scale])
                }] : [];
            });

            note.hidden = Boolean(series.length);
            note.textContent = series.length ? '' : wallText('emptyHistory');
            const summary = this.historySummary?.(row, histories, now - windowMs);
            if (summary) {
                note.textContent = summary;
                note.hidden = false;
            }

            const axisLabel = { color: this.theme.axis };
            chart.setOption({
                animation: false, color: this.theme.series,
                grid: { left: 14, right: 20, top: series.length > 1 ? 35 : 15, bottom: 14, containLabel: true },
                legend: { show: series.length > 1, textStyle: axisLabel },
                tooltip: { trigger: 'axis', renderMode: 'richText' },
                aria: { enabled: true },
                xAxis: { type: 'time', min: now - windowMs, max: now, axisLabel },
                yAxis: { type: 'value', min: 0, max: this.layout.chartMax, axisLabel, splitLine: { lineStyle: { color: this.theme.grid } } },
                series
            }, { notMerge: true });
        } catch {
            if (this.historyCache === request) this.historyCache = null;
            if (id === this.historyId) {
                note.textContent = wallText('chartError');
                note.hidden = false;
            }
        }
    }

    destroy() {
        this.loadId++;
        this.historyId++;
        this.resizeObserver?.disconnect();
        chrome.storage.onChanged.removeListener(this.onStorageChange);
        super.destroy();
    }
}

function mountTemplateDashboard(Dashboard) {
    document.addEventListener('DOMContentLoaded', () => {
        const screen = new Dashboard();
        window.addEventListener('beforeunload', () => screen.destroy(), { once: true });
        screen.initialize();
    });
}

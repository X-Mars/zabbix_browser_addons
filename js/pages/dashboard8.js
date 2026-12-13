class MysqlDashboard extends TemplateDashboard {
    constructor() {
        super('mysql', {
            title: 'mysqlTargets',
            sortMetric: 'reachable',
            ascending: true,
            columns: [
                ['instance'], ['connections', 'connections', 'count'],
                ['slow', 'slow', 'rate'], ['reachability', 'reachable', 'probe']
            ]
        });
    }

    describeMetrics() {
        return probeCards(this.rows, 'mysqlTargets');
    }

    renderInsight(selected) {
        this.element('insightTitle').textContent = wallText('mysqlReadout');
        const list = document.createElement('dl');
        list.className = 'wall-readouts';
        for (const [metric, format] of [['connections', 'count'], ['running', 'count'], ['slow', 'rate'], ['uptime', 'uptime']]) {
            const item = document.createElement('div');
            const label = document.createElement('dt');
            const value = document.createElement('dd');
            label.textContent = wallText(metric);
            value.textContent = wallNumber(readMetric(selected, metric), format);
            item.append(label, value);
            list.append(item);
        }
        this.element('insight').replaceChildren(list);
    }
}

mountTemplateDashboard(MysqlDashboard);

class ServerHealthDashboard extends TemplateDashboard {
    constructor() {
        super('server', { chartLabel: 'queueTrend' });
    }

    describeMetrics(selected) {
        return [
            ['queue', readMetric(selected, 'queue'), 'count'],
            ['queueLong', readMetric(selected, 'queueLong'), 'count', 'risk'],
            ['cache', readMetric(selected, 'cache'), 'percent'],
            ['historySyncer', readMetric(selected, 'process:history syncer'), 'percent']
        ];
    }

    renderInventory(selected) {
        this.element('tableTitle').textContent = wallText('serverReadout');
        const metrics = ['queue', 'queueLong', 'cache', 'preprocessing'];
        this.renderTable('table', ['item', 'latest', 'state'], metrics.map(metric => [
            wallText(metric),
            wallNumber(readMetric(selected, metric), metric === 'cache' ? 'percent' : 'count'),
            wallText(selected.metrics[metric]?.status || 'missing')
        ]));
    }

    renderInsight(selected) {
        const processes = Object.entries(selected.metrics)
            .filter(([name, sample]) => name.startsWith('process:') && sample.value !== null)
            .map(([name, sample]) => [name.slice('process:'.length), sample.value])
            .sort((a, b) => b[1] - a[1]).slice(0, 6);
        this.bars('processes', processes, 'percent');
    }
}

mountTemplateDashboard(ServerHealthDashboard);

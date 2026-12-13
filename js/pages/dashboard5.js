class IcmpDashboard extends TemplateDashboard {
    constructor() {
        super('icmp', {
            title: 'icmpTargets',
            sortMetric: 'reachable',
            ascending: true,
            chartScale: 1000,
            columns: [
                ['target'], ['loss', 'loss', 'percent'],
                ['latency', 'latency', 'milliseconds'], ['reachability', 'reachable', 'probe']
            ]
        });
    }

    describeMetrics() {
        return probeCards(this.rows, 'icmpTargets');
    }

    inventoryCell(row, metric, format) {
        if (metric === 'latency' && readMetric(row, 'reachable') !== 1) return '—';
        return super.inventoryCell(row, metric, format);
    }

    renderInsight() {
        const rankedLoss = this.rows.filter(row => readMetric(row, 'loss') !== null)
            .sort((a, b) => readMetric(b, 'loss') - readMetric(a, 'loss')).slice(0, 6);
        this.bars('loss', rankedLoss.map(row => [row.name, readMetric(row, 'loss')]), 'percent');
    }
}

mountTemplateDashboard(IcmpDashboard);

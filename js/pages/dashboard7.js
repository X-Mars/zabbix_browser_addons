class InterfaceDashboard extends TemplateDashboard {
    constructor() {
        super('interfaces', {
            title: 'interfaceRates',
            sortMetric: 'tx',
            chartLabel: 'traffic',
            chartScale: 1e-9,
            columns: [['interface'], ['rx', 'rx', 'bits'], ['tx', 'tx', 'bits'], ['state', 'rx', 'state']]
        });
    }

    describeMetrics() {
        const errorSamples = this.rows.filter(row => readMetric(row, 'rxErrors') !== null || readMetric(row, 'txErrors') !== null);
        const outbound = this.rows.map(row => readMetric(row, 'tx')).filter(value => value !== null);
        return [
            ['interfacesCount', this.rows.length, 'count'],
            ['trafficCount', this.rows.filter(row => readMetric(row, 'rx') !== null && readMetric(row, 'tx') !== null).length, 'count'],
            ['errorCount', errorSamples.length ? errorSamples.filter(row => readMetric(row, 'rxErrors') > 0 || readMetric(row, 'txErrors') > 0).length : null, 'count', 'warn'],
            ['txMax', outbound.length ? outbound.reduce((max, value) => Math.max(max, value)) : null, 'bits']
        ];
    }

    inventoryCell(row, metric, format) {
        if (format !== 'state') return super.inventoryCell(row, metric, format);
        const rx = row.metrics.rx?.status || 'missing';
        const tx = row.metrics.tx?.status || 'missing';
        if (rx === tx) return wallText(rx);
        if (rx === 'unsupported' || tx === 'unsupported') return wallText('unsupported');
        if (rx === 'ready' || tx === 'ready') return wallText('partial');
        return wallText(rx === 'missing' ? tx : rx);
    }

    renderInsight() {
        const errors = row => Math.max(readMetric(row, 'rxErrors'), readMetric(row, 'txErrors'));
        const rows = this.rows.filter(row => readMetric(row, 'rxErrors') !== null || readMetric(row, 'txErrors') !== null)
            .sort((a, b) => errors(b) - errors(a)).slice(0, 6);

        this.element('insightTitle').textContent = wallText('errors');
        this.renderTable('insight', ['interface', 'rxErrors', 'txErrors'], rows.map(row => [
            this.targetName(row), wallNumber(readMetric(row, 'rxErrors'), 'rate'), wallNumber(readMetric(row, 'txErrors'), 'rate')
        ]));
    }
}

mountTemplateDashboard(InterfaceDashboard);

class FilesystemDashboard extends TemplateDashboard {
    constructor() {
        super('storage', {
            title: 'volumeRank',
            sortMetric: 'usage',
            chartMax: 100,
            columns: [
                ['volume'], ['capacity', 'total', 'bytes'], ['used', 'used', 'bytes'],
                ['usage', 'usage', 'percent'], ['state', 'usage', 'state']
            ]
        });
    }

    describeMetrics() {
        const measured = this.rows.filter(row => readMetric(row, 'total') !== null && readMetric(row, 'used') !== null);
        const usage = this.rows.map(row => readMetric(row, 'usage')).filter(value => value !== null);
        return [
            ['volumeCount', this.rows.length, 'count'], ['capacityCount', measured.length, 'count'],
            ['capacityTotal', measured.length ? measured.reduce((sum, row) => sum + readMetric(row, 'used'), 0) : null, 'bytes'],
            ['usageMax', usage.length ? usage.reduce((max, value) => Math.max(max, value)) : null, 'percent']
        ];
    }

    renderInsight() {
        const values = this.rows.map(row => readMetric(row, 'usage')).filter(value => value !== null);
        const groups = [
            [wallText('less70'), values.filter(value => value < 70).length],
            [wallText('between70and85'), values.filter(value => value >= 70 && value < 85).length],
            [wallText('atLeast85'), values.filter(value => value >= 85).length]
        ];
        this.bars('volumeDistribution', values.length ? groups : [], 'count', values.length);
    }

    historySummary(row, histories, windowStart) {
        const first = histories[0]?.[0];
        const last = readMetric(row, 'usage');
        if (!first || first[0] > windowStart + 3 * 3600000 || last === null) return '';
        const change = last - first[1];
        return wallText('change', { change: (change > 0 ? '+' : '') + wallNumber(change, 'rate') });
    }
}

mountTemplateDashboard(FilesystemDashboard);

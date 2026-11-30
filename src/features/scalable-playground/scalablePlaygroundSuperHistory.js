export function createSuperHistoryImporter() {
    const imported = new WeakMap();

    return (superProvenance, provenances) => {
        const histories = Object.values(provenances);
        if (!superProvenance?.registeredWidgets || !histories.every(history => superProvenance.registeredWidgets.has(history.widgetId))) return 0;

        const previous = imported.get(superProvenance) ?? new Map();
        const pending = histories.filter(history => {
            const entry = previous.get(history.widgetId);
            return !entry || entry.records !== superProvenance.detailedData.get(history.widgetId);
        });
        const interactions = pending.flatMap(history => history.data
            .filter(record => record.kind === "interaction")
            .map(record => ({ widgetId: history.widgetId, time: new Date(record.timestamp) }))
        ).sort((left, right) => left.time - right.time);

        for (const interaction of interactions) {
            superProvenance.insert(interaction.widgetId, { time: interaction.time });
        }
        for (const history of pending) {
            previous.set(history.widgetId, { records: superProvenance.detailedData.get(history.widgetId) });
        }
        imported.set(superProvenance, previous);
        return interactions.length;
    };
}

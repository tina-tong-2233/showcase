export const MAX_SIMULATED_INTERACTIONS = 100_000;

const cityNames = ["New York", "London", "Paris", "Mumbai"];
const meatNames = ["Chicken", "Beef", "Lamb"];
const toppingNames = ["Cheese", "Mushroom", "Peppers"];
const searchTerms = ["London", "London hotels", "Paris", "New York", "Mumbai", "Paris museums", "London map", "New York hotels"];
const copyValue = value => Array.isArray(value) ? [...value] : value;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function seededRandom(seed) {
    let state = seed;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function weightedChoice(items, weights, random) {
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let remaining = random() * total;
    for (let index = 0; index < items.length; index += 1) {
        remaining -= weights[index];
        if (remaining < 0) return items[index];
    }
    return items.at(-1);
}

function createPhase(options, previous, random) {
    const weights = options.map((_, index) => 1 / ((index + 1) ** 1.6));
    const anchor = weightedChoice(options, weights, random);
    const carried = previous.filter(option => option !== anchor);
    const second = carried.length && random() < 0.7
        ? carried[Math.floor(random() * carried.length)]
        : weightedChoice(options.filter(option => option !== anchor), options.filter(option => option !== anchor).map(option => weights[options.indexOf(option)]), random);
    const active = [anchor, second];
    const others = options.filter(option => !active.includes(option));
    if (others.length && random() < 0.3) active.push(others[Math.floor(random() * others.length)]);
    return { active, remaining: 30 + Math.floor(random() * 171), exploration: 0.05 + random() * 0.1 };
}

function selectionHistory(count, options, initial, seed, { multiple = false, text = false } = {}) {
    const random = seededRandom(seed);
    let current = copyValue(initial);
    let phase = { active: [], remaining: 0 };
    return Array.from({ length: count }, () => {
        if (phase.remaining === 0) phase = createPhase(options, phase.active, random);
        phase.remaining -= 1;
        if (multiple) {
            const selected = new Set(current);
            const desired = new Set(phase.active.filter((_, index) => random() < [0.9, 0.45, 0.2][index]));
            const differences = phase.active.filter(option => selected.has(option) !== desired.has(option));
            const candidates = random() < phase.exploration ? options : differences.length ? differences : phase.active;
            const option = weightedChoice(candidates, candidates.map(candidate => candidate === phase.active[0] ? 3 : 1), random);
            if (selected.has(option)) selected.delete(option);
            else selected.add(option);
            current = options.filter(option => selected.has(option));
        } else {
            const pool = random() < phase.exploration ? options : phase.active;
            const previous = text ? current : current[0];
            const candidates = text ? pool : pool.filter(option => option !== previous);
            const next = weightedChoice(candidates, candidates.map(option => [0.68, 0.25, 0.07][phase.active.indexOf(option)] ?? 0.03), random);
            current = text ? next : [next];
        }
        return copyValue(current);
    });
}

function sliderHistory(count, seed, range = false) {
    const random = seededRandom(seed);
    const centers = [22, 48, 76, 91];
    let center = range ? 50 : 25;
    let radius = 30;
    let target = center;
    let previousTarget = center;
    let targetRadius = radius;
    let alternative = center;
    let remaining = 0;
    let previous = range ? [0, 100] : [25];
    return Array.from({ length: count }, () => {
        if (remaining === 0) {
            const nextTarget = random() < 0.25
                ? previousTarget
                : weightedChoice(centers, [0.45, 0.3, 0.2, 0.05], random) + random() * 10 - 5;
            previousTarget = target;
            target = clamp(nextTarget, 5, 95);
            alternative = clamp(target + (random() < 0.5 ? -1 : 1) * (5 + random() * 12), 2, 98);
            targetRadius = 5 + random() * 22;
            remaining = 30 + Math.floor(random() * 171);
        }
        remaining -= 1;
        const localTarget = random() < 0.75 ? target : alternative;
        center = random() < 0.04
            ? 5 + random() * 90
            : clamp(center + (localTarget - center) * (0.15 + random() * 0.35) + (random() - 0.5) * 7, 0, 100);
        radius = clamp(radius + (targetRadius - radius) * 0.2 + (random() - 0.5) * 3, 3, 35);
        let value = range
            ? [Math.round(clamp(center - radius, 0, 99)), Math.round(clamp(center + radius, 1, 100))]
            : [Math.round(center)];
        if (value.every((entry, index) => entry === previous[index])) {
            if (range) value[1] += value[1] < 100 ? 1 : -1;
            else value[0] += value[0] < 100 ? 1 : -1;
        }
        previous = value;
        return value;
    });
}

const definitions = [
    { id: "checkbox-group", type: "checkbox-group", initial: ["Chicken", "Beef"], generate: count => selectionHistory(count, meatNames, ["Chicken", "Beef"], 103, { multiple: true }) },
    { id: "input-text", type: "input-text", initial: "", generate: count => selectionHistory(count, searchTerms, "", 211, { text: true }) },
    { id: "radiobutton-group", type: "radio-group", initial: ["Cheese"], generate: count => selectionHistory(count, toppingNames, ["Cheese"], 307) },
    { id: "single-slider", type: "single-slider", initial: [25], generate: count => sliderHistory(count, 401) },
    { id: "single-select-dropdown", type: "dropdown", initial: ["New York"], generate: count => selectionHistory(count, cityNames, ["New York"], 503) },
    { id: "multi-select-dropdown", type: "multiselect", initial: ["New York", "London"], generate: count => selectionHistory(count, cityNames, ["New York", "London"], 601, { multiple: true }) },
    { id: "range-slider", type: "range-slider", initial: [0, 100], generate: count => sliderHistory(count, 701, true) },
];

let templates;
let timeOffsets;

function interactionOffsets(count) {
    const random = seededRandom(809);
    let elapsed = 0;
    return Array.from({ length: count }, () => {
        const activity = random();
        elapsed += activity < 0.85
            ? 300 + Math.floor(random() * 2700)
            : activity < 0.97
                ? 5000 + Math.floor(random() * 20000)
                : 30000 + Math.floor(random() * 150000);
        return elapsed;
    });
}

export function createSimulatedProvenance(count, { idPrefix = "scalable-", mode = "interaction", now = Date.now() } = {}) {
    if (!Number.isInteger(count) || count < 0 || count > MAX_SIMULATED_INTERACTIONS) {
        throw new RangeError(`Simulation count must be an integer between 0 and ${MAX_SIMULATED_INTERACTIONS}.`);
    }
    if (!timeOffsets || timeOffsets.length < count) {
        templates = definitions.map(definition => definition.generate(count));
        timeOffsets = interactionOffsets(count);
    }
    const start = now - (count ? timeOffsets[count - 1] : 0) - 1700;
    const provenances = Object.fromEntries(definitions.map((definition, widgetIndex) => {
        const data = [{
            value: copyValue(definition.initial),
            timestamp: new Date(start).toISOString(),
            kind: "baseline",
            source: "initial",
        }];
        for (let index = 0; index < count; index += 1) {
            data.push({
                value: copyValue(templates[widgetIndex][index]),
                timestamp: new Date(start + timeOffsets[index] + widgetIndex * 100).toISOString(),
                kind: "interaction",
                source: "external",
            });
        }
        return [definition.id, {
            schemaVersion: 2,
            widgetId: `${idPrefix}${definition.id}`,
            widgetType: definition.type,
            mode,
            sampleIntervalMs: 1000,
            data,
        }];
    }));
    return { count, provenances };
}

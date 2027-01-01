const triggerDefaults = () => ({ type: "interaction", automatic: true, interaction: 50, time: 3600 });
let nextEditorId = 0;
const editorId = () => `scalability-${++nextEditorId}`;

export const actionStrategies = temporal => ["clipping", "smoothing", temporal ? "zoom_in" : "window", "binning"];

const conflictingStrategy = { binning: "smoothing", smoothing: "binning" };

export function canSelectActionStrategy(strategy, actions, actionId) {
    return !actions.some(action => (actionId === undefined || action.id !== actionId)
        && (action.strategy === strategy || action.strategy === conflictingStrategy[strategy]));
}

export const createCondition = (type = "comparison") => ({
    id: editorId(), type, metric: "interactions", operator: "gte", value: 50,
    children: type === "comparison" ? [] : [createCondition()],
});

export const createRule = () => ({ id: editorId(), when: createCondition(), apply: [] });

const actionDefaults = strategy => ({
    strategy,
    algorithm: "defined_interval",
    definedBinInterval: 5,
    binCount: 10,
    binBreaks: "",
    window: { window_size: 50, window_start: 0 },
    clipping: triggerDefaults(),
    smoothing: {
        method: "savgol",
        savgol: { window_size: 5, degree: 3 },
        gaussian: { sigma: 2, truncate: 3 },
        bspline: { degree: 3, smoothing_factor: 0.5, knot_spacing: 10 },
        trigger: triggerDefaults(),
        blur_radius: 5,
    },
    zoom: {
        modes: ["interactions", "values", "interactions-values"],
        visibility: "all-active",
        auto_zoom: true,
        trigger: triggerDefaults(),
    },
});

export const createScalabilityAction = strategy => ({ id: editorId(), ...actionDefaults(strategy) });

export const binAlgorithms = {
    defined_interval: { label: "Defined Interval", parameter: "defined_bin_interval" },
    equal_interval: { label: "Equal Interval", parameter: "bin_count" },
    geometric_interval: { label: "Geometric Interval", parameter: "bin_count" },
    exponential_interval: { label: "Exponential Interval", parameter: "bin_count" },
    quantile: { label: "Quantile", parameter: "bin_count" },
    percentile: { label: "Percentile" },
    box_plot: { label: "Box Plot" },
    standard_deviation: { label: "Standard Deviation", parameter: "bin_count" },
    maximum_breaks: { label: "Maximum Breaks", parameter: "bin_count" },
    pretty_breaks: { label: "Pretty Breaks", parameter: "bin_count" },
    ck_means: { label: "CK-Means", parameter: "bin_count" },
    head_tail_breaks: { label: "Head/Tail Breaks" },
    fisher_jenks: { label: "Fisher-Jenks", parameter: "bin_count" },
    unclassed: { label: "Unclassed" },
    unique: { label: "Unique" },
    manual_interval: { label: "Manual Interval", parameter: "bin_breaks" },
    resiliency: { label: "Resiliency", parameter: "bin_count" },
};

export const binInteger = value => Number.isSafeInteger(value) && value >= 1;
export const maxBinCount = 100;
export const maxBinBreaks = 9999;

function parseBinBreaks(value) {
    const entries = value.trim() ? value.split(",").map(entry => entry.trim()) : [];
    if (entries.length > maxBinBreaks || entries.some(entry => !/^[+-]?\d+$/.test(entry) || !Number.isSafeInteger(Number(entry)))) return null;
    return entries.map(Number);
}

const viewDefaults = strategy => ({
    ...actionDefaults(strategy),
    composite: { rules: [], default: [] },
});

export const createScalabilitySettings = () => ({
    aggregate: viewDefaults("none"),
    temporal: viewDefaults("zoom_in"),
});

const positive = value => Number.isFinite(value) && value > 0;
const integer = value => Number.isInteger(value) && value > 0;
const validSavgolWindow = size => integer(size) && size >= 3 && size % 2 === 1;
const validTrigger = trigger => integer(trigger[trigger.type]);
const threshold = trigger => ({ type: trigger.type, threshold: trigger[trigger.type] });

export function setSavgolWindow(smoothing, windowSize) {
    const { degree } = smoothing.savgol;
    return { ...smoothing, savgol: {
        window_size: windowSize,
        degree: validSavgolWindow(windowSize) && degree >= windowSize ? windowSize - 1 : degree,
    } };
}

function buildScalabilityView(view, temporal) {
    const errors = [];
    const buildCondition = (condition, title) => {
        if (condition.type === "all" || condition.type === "any") {
            if (!condition.children.length) errors.push(title + ": condition group must not be empty.");
            return { [condition.type]: condition.children.map((child, index) => buildCondition(child, `${title} / Condition ${index + 1}`)) };
        }
        if (condition.type !== "comparison" || !["interactions", "time"].includes(condition.metric) || !["lt", "lte", "gt", "gte", "eq"].includes(condition.operator)) errors.push(title + ": invalid comparison.");
        if (!Number.isFinite(condition.value) || condition.value < 0) errors.push(title + ": comparison value must be a finite nonnegative number.");
        return { [condition.metric]: { [condition.operator]: condition.value } };
    };
    const buildAction = (view, temporal, title, composite = false) => {
        const result = { strategy: view.strategy };
        if (!temporal && view.strategy === "window") {
            const window = view.window;
            if (!integer(window.window_size) || window.window_size > 100 || !Number.isInteger(window.window_start) || window.window_start < 0 || window.window_start > 100 - window.window_size) errors.push(title + ": window size must be 1–100 and start must be 0–(100 − size).");
            result.window_options = { window_size: window.window_size, window_start: window.window_start };
        }
        if (view.strategy === "clipping") {
            if (!view.clipping.automatic && !validTrigger(view.clipping)) errors.push(title + ": threshold must be a positive integer.");
            result.clipping_options = { trigger: view.clipping.automatic ? { type: view.clipping.type } : threshold(view.clipping) };
        }
        if (view.strategy === "binning") {
            const { algorithm, binCount, definedBinInterval, binBreaks } = view;
            const options = { algorithm };
            const method = Object.hasOwn(binAlgorithms, algorithm) ? binAlgorithms[algorithm] : null;
            if (!method) {
                errors.push(title + ": unknown binning algorithm.");
            } else if (method.parameter === "defined_bin_interval") {
                if (!binInteger(definedBinInterval)) errors.push(title + ": defined bin interval must be a positive integer.");
                options.defined_bin_interval = definedBinInterval;
            } else if (method.parameter === "bin_count") {
                if (!binInteger(binCount) || binCount > maxBinCount) errors.push(title + `: bin count must be an integer from 1 to ${maxBinCount}.`);
                options.bin_count = binCount;
            } else if (method.parameter === "bin_breaks") {
                const parsed = parseBinBreaks(binBreaks);
                if (!parsed) errors.push(title + `: bin breaks must be a comma-separated list of at most ${maxBinBreaks} integers.`);
                else options.bin_breaks = parsed;
            }
            result.binning_options = options;
        }
        if (view.strategy === "smoothing") {
            const smoothing = view.smoothing;
            const options = smoothing[smoothing.method];
            const valid = smoothing.method === "savgol"
                ? validSavgolWindow(options.window_size) && integer(options.degree) && options.degree < options.window_size
                : smoothing.method === "gaussian"
                    ? positive(options.sigma) && positive(options.truncate)
                    : integer(options.degree) && options.degree <= 5 && Number.isFinite(options.smoothing_factor) && options.smoothing_factor >= 0 && options.smoothing_factor <= 1 && positive(options.knot_spacing);
            if (!valid) errors.push(title + ": invalid smoothing parameters.");
            const usesTrigger = temporal || !composite;
            if (usesTrigger && !validTrigger(smoothing.trigger)) errors.push(title + ": threshold must be a positive integer.");
            if (temporal && !(Number.isFinite(smoothing.blur_radius) && smoothing.blur_radius >= 0)) errors.push(title + ": blur must be zero or greater.");
            result.smoothing_options = {
                ...(usesTrigger ? { trigger: threshold(smoothing.trigger) } : {}),
                method: { type: smoothing.method, options: { ...options } },
                ...(temporal ? { blur_radius: smoothing.blur_radius } : {}),
            };
        }
        if (view.strategy === "zoom_in") {
            const zoom = view.zoom;
            if (!zoom.modes.length) errors.push(title + ": select at least one zoom dimension.");
            const usesTrigger = zoom.visibility !== "off" && ((!composite && zoom.visibility === "after-trigger") || zoom.auto_zoom);
            if (usesTrigger && !validTrigger(zoom.trigger)) errors.push(title + ": threshold must be a positive integer.");
            result.zoom_in_options = {
                modes: [...zoom.modes],
                visibility: zoom.visibility,
                ...(usesTrigger ? { trigger: { ...threshold(zoom.trigger), auto_zoom: zoom.auto_zoom } } : {}),
            };
        }
        return result;
    };
    const buildActions = (actions, temporal, title) => {
        const seen = new Set();
        return actions.map((action, index) => {
            const path = `${title} / Action ${index + 1}`;
            if (!actionStrategies(temporal).includes(action.strategy)) errors.push(path + ": strategy is not allowed in this view.");
            if (seen.has(action.strategy)) errors.push(path + ": duplicate strategy.");
            if (seen.has(conflictingStrategy[action.strategy])) errors.push(path + ": Binning and Smoothing cannot be combined in the same branch.");
            seen.add(action.strategy);
            return buildAction(action, temporal, path, true);
        });
    };
    const title = temporal ? "Temporal View" : "Aggregate View";
    const config = view.strategy !== "composite"
        ? buildAction(view, temporal, title)
        : {
            strategy: "composite",
            rules: view.composite.rules.map((rule, index) => ({
                when: buildCondition(rule.when, `${title} / Rule ${index + 1} / When`),
                apply: buildActions(rule.apply, temporal, `${title} / Rule ${index + 1} / Apply`),
            })),
            default: buildActions(view.composite.default, temporal, `${title} / Default`),
        };
    return { config, errors };
}

export function updateAppliedSettings(previous, next) {
    const aggregate = buildScalabilityView(next.aggregate, false).errors.length ? previous.aggregate : next.aggregate;
    const temporal = buildScalabilityView(next.temporal, true).errors.length ? previous.temporal : next.temporal;
    return aggregate === previous.aggregate && temporal === previous.temporal ? previous : { aggregate, temporal };
}

const compositeActions = ({ rules, default: defaultActions }) => [...rules.flatMap(rule => rule.apply), ...defaultActions];

export function buildScalability(settings) {
    const aggregate = buildScalabilityView(settings.aggregate, false);
    const temporal = buildScalabilityView(settings.temporal, true);
    const scalability = { aggregate_view: aggregate.config, temporal_view: temporal.config };
    return { scalability, errors: [...aggregate.errors, ...temporal.errors] };
}

const viewActions = view => view.strategy === "composite" ? compositeActions(view) : [view];

export const isSlider = id => ["single-slider", "range-slider"].includes(id);

export function supportsStrategy(id, view, strategy, { composite = false } = {}) {
    if (strategy === "none" || strategy === "composite") return true;
    if (strategy === "window") return view === "aggregate_view" && isSlider(id);
    if (strategy === "binning") return view === "temporal_view"
        ? (isSlider(id) && !composite) || ["input-text", "checkbox-group", "radiobutton-group", "single-select-dropdown", "multi-select-dropdown", "superprovenance"].includes(id)
        : isSlider(id);
    if (id === "superprovenance") return strategy === "clipping" || (view === "temporal_view" && ["smoothing", "zoom_in"].includes(strategy));
    if (isSlider(id)) return view === "temporal_view" || strategy !== "zoom_in";
    if (view === "aggregate_view") return strategy === "clipping";
    return true;
}

export function effectiveScalability(id, scalability) {
    return Object.fromEntries(["aggregate_view", "temporal_view"].map(view => {
        const selected = scalability[view];
        const adapt = action => {
            const result = { ...action };
            if (!isSlider(id)) delete result.window_options;
            if (result.strategy === "zoom_in" && !isSlider(id)) result.zoom_in_options = { ...result.zoom_in_options, modes: ["interactions"] };
            if (result.smoothing_options && view === "temporal_view") {
                const { method, trigger, blur_radius } = result.smoothing_options;
                result.smoothing_options = {
                    ...(trigger ? { trigger } : {}),
                    ...(isSlider(id) || id === "input-text" ? { method } : { blur_radius }),
                };
            }
            return result;
        };
        if (selected.strategy === "composite") {
            const actions = items => items.filter(action => supportsStrategy(id, view, action.strategy, { composite: true })).map(adapt);
            return [view, { strategy: "composite", rules: selected.rules.map(rule => ({ when: rule.when, apply: actions(rule.apply) })), default: actions(selected.default) }];
        }
        return [view, supportsStrategy(id, view, selected.strategy) ? adapt(selected) : { strategy: "none" }];
    }));
}

export function strategyAvailabilityMessage(id, view, config) {
    const composite = config.strategy === "composite";
    const unsupported = viewActions(config).some(action => !supportsStrategy(id, view, action.strategy, { composite }));
    if (!unsupported) return null;
    return `Selected scalability strategy not supported in ${view === "aggregate_view" ? "aggregate" : "temporal"} view`;
}

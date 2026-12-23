const triggerDefaults = () => ({ type: "interaction", automatic: true, interaction: 50, time: 3600 });
let nextEditorId = 0;
const editorId = () => `scalability-${++nextEditorId}`;

export const actionStrategies = temporal => temporal ? ["clipping", "smoothing", "zoom_in"] : ["clipping", "smoothing", "window"];

export const createCondition = (type = "comparison") => ({
    id: editorId(), type, metric: "interactions", operator: "gte", value: 50,
    children: type === "comparison" ? [] : [createCondition()],
});

export const createRule = () => ({ id: editorId(), when: createCondition(), apply: [] });

const actionDefaults = strategy => ({
    strategy,
    window: { window_size: 100, window_start: 0 },
    clipping: triggerDefaults(),
    smoothing: {
        method: "savgol",
        savgol: { window_size: 5, degree: 3 },
        gaussian: { sigma: 2, truncate: 3 },
        bspline: { degree: 3, smoothing_factor: 0.5, knot_spacing: 10 },
        trigger: triggerDefaults(),
        blur_radius: 1.2,
    },
    zoom: {
        modes: ["interactions", "values", "interactions-values"],
        visibility: "all-active",
        auto_zoom: false,
        cross_filtering: true,
        trigger: triggerDefaults(),
    },
});

export const createScalabilityAction = strategy => ({ id: editorId(), ...actionDefaults(strategy) });

const viewDefaults = strategy => ({ ...actionDefaults(strategy), composite: { rules: [], default: [] } });

export const createScalabilitySettings = () => ({
    aggregate: viewDefaults("none"),
    temporal: viewDefaults("zoom_in"),
});

const positive = value => Number.isFinite(value) && value > 0;
const integer = value => Number.isInteger(value) && value > 0;
const validTrigger = trigger => integer(trigger[trigger.type]);
const threshold = trigger => ({ type: trigger.type, threshold: trigger[trigger.type] });

export function buildScalability(settings) {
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
        if (view.strategy === "smoothing") {
            const smoothing = view.smoothing;
            const options = smoothing[smoothing.method];
            const valid = smoothing.method === "savgol"
                ? integer(options.window_size) && options.window_size >= 3 && options.window_size % 2 === 1 && integer(options.degree) && options.degree < options.window_size
                : smoothing.method === "gaussian"
                    ? positive(options.sigma) && positive(options.truncate)
                    : integer(options.degree) && options.degree <= 5 && Number.isFinite(options.smoothing_factor) && options.smoothing_factor >= 0 && options.smoothing_factor <= 1 && positive(options.knot_spacing);
            if (!valid) errors.push(title + ": invalid smoothing parameters.");
            if (!composite && !validTrigger(smoothing.trigger)) errors.push(title + ": threshold must be a positive integer.");
            if (temporal && !(Number.isFinite(smoothing.blur_radius) && smoothing.blur_radius >= 0)) errors.push(title + ": blur must be zero or greater.");
            result.smoothing_options = {
                method: { type: smoothing.method, options: { ...options } },
                ...(!composite ? { trigger: threshold(smoothing.trigger) } : {}),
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
            seen.add(action.strategy);
            return buildAction(action, temporal, path, true);
        });
    };
    const buildView = (view, temporal) => {
        const title = temporal ? "Temporal View" : "Aggregate View";
        if (view.strategy !== "composite") return buildAction(view, temporal, title);
        return {
            strategy: "composite",
            rules: view.composite.rules.map((rule, index) => ({
                when: buildCondition(rule.when, `${title} / Rule ${index + 1} / When`),
                apply: buildActions(rule.apply, temporal, `${title} / Rule ${index + 1} / Apply`),
            })),
            default: buildActions(view.composite.default, temporal, `${title} / Default`),
        };
    };
    const scalability = { aggregate_view: buildView(settings.aggregate, false), temporal_view: buildView(settings.temporal, true) };
    const linkedFocus = settings.temporal.zoom.cross_filtering && viewActions(scalability.temporal_view).some(action => action.strategy === "zoom_in" && action.zoom_in_options.visibility !== "off");
    return { scalability, linkedFocus, errors };
}

const viewActions = view => view.strategy === "composite" ? [...view.rules.flatMap(rule => rule.apply), ...view.default] : [view];

export const isSlider = id => ["single-slider", "range-slider"].includes(id);

export function supportsStrategy(id, view, strategy) {
    if (strategy === "none" || strategy === "composite") return true;
    if (strategy === "window") return view === "aggregate_view" && isSlider(id);
    if (id === "superprovenance") return ["clipping", "smoothing"].includes(strategy) || (view === "temporal_view" && strategy === "zoom_in");
    if (isSlider(id)) return view === "temporal_view" || strategy !== "zoom_in";
    if (view === "aggregate_view") return strategy === "clipping";
    return strategy !== "smoothing" || id !== "input-text";
}

export function effectiveScalability(id, scalability) {
    return Object.fromEntries(["aggregate_view", "temporal_view"].map(view => {
        const selected = scalability[view];
        const adapt = action => {
            const result = { ...action };
            if (!isSlider(id)) delete result.window_options;
            if (result.zoom_in_options && !isSlider(id)) result.zoom_in_options = { ...result.zoom_in_options, modes: ["interactions"] };
            if (result.smoothing_options && !isSlider(id) && id !== "superprovenance") result.smoothing_options = { blur_radius: result.smoothing_options.blur_radius };
            return result;
        };
        if (selected.strategy === "composite") {
            const actions = items => items.filter(action => supportsStrategy(id, view, action.strategy)).map(adapt);
            return [view, { strategy: "composite", rules: selected.rules.map(rule => ({ when: rule.when, apply: actions(rule.apply) })), default: actions(selected.default) }];
        }
        return [view, supportsStrategy(id, view, selected.strategy) ? adapt(selected) : { strategy: "none" }];
    }));
}

export function strategyAvailabilityMessage(id, view, config) {
    const actions = viewActions(config);
    const unsupported = actions.filter(action => !supportsStrategy(id, view, action.strategy));
    if (!unsupported.length) return null;
    if (config.strategy !== "composite") return "Current scalability strategy not available";
    return unsupported.length === actions.length
        ? "Configured composite strategies are not available for this widget and view."
        : "Some configured composite strategies are not available for this widget and view.";
}

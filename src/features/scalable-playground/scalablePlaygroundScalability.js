const thresholdDefaults = () => ({ automatic: true, interaction: 50, time: 3600 });
const triggerDefaults = () => ({ type: "interaction", ...thresholdDefaults() });

const viewDefaults = (strategy, blur) => ({
    strategy,
    blur,
    clipping: { ...thresholdDefaults(), typeByMode: {} },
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
        trigger: triggerDefaults(),
    },
});

export const createScalabilitySettings = () => ({
    aggregate: viewDefaults("none", 5),
    temporal: {
        ...viewDefaults("zoom_in", 3),
        text: { auto: true, mode: "scatter", zoom: false },
    },
    window: { enabled: true, window_size: 50, window_start: 0 },
});

const positive = value => Number.isFinite(value) && value > 0;
const integer = value => Number.isInteger(value) && value > 0;
const validTrigger = trigger => integer(trigger[trigger.type]);
const threshold = trigger => ({ type: trigger.type, threshold: trigger[trigger.type] });

export const clippingTriggerForMode = (clipping, mode) => ({
    ...clipping,
    type: clipping.typeByMode[mode] ?? mode,
});

export function buildScalability(settings, mode = "interaction") {
    const errors = [];
    const buildView = (view, temporal) => {
        const result = { strategy: view.strategy };
        const title = temporal ? "Temporal View" : "Aggregate View";
        if (view.strategy === "clipping") {
            const clipping = clippingTriggerForMode(view.clipping, mode);
            const customThreshold = !clipping.automatic && validTrigger(clipping);
            if (!clipping.automatic && !customThreshold) errors.push(title + ": threshold must be a positive integer.");
            result.clipping_options = { trigger: customThreshold ? threshold(clipping) : { type: clipping.type } };
        }
        if (view.strategy === "blur") {
            const value = view.blur;
            if (temporal && !integer(value)) errors.push(title + ": bin width must be a positive integer.");
            if (!temporal && !(Number.isFinite(value) && value >= 0)) errors.push(title + ": bin width must be zero or greater.");
            result.blur_options = temporal ? { threshold: value } : { blur: value };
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
            if (!validTrigger(smoothing.trigger)) errors.push(title + ": threshold must be a positive integer.");
            if (temporal && !(Number.isFinite(smoothing.blur_radius) && smoothing.blur_radius >= 0)) errors.push(title + ": blur must be zero or greater.");
            result.smoothing_options = {
                method: { type: smoothing.method, options: { ...options } },
                trigger: threshold(smoothing.trigger),
                ...(temporal ? {
                    blur_radius: smoothing.blur_radius,
                    text_mode: view.text.auto ? "auto" : view.text.mode,
                } : {}),
            };
        }
        if (temporal && view.strategy === "smoothing" && view.text.zoom) {
            result.zoom_in_options = { enabled: true };
        }
        if (view.strategy === "zoom_in") {
            const zoom = view.zoom;
            if (!zoom.modes.length) errors.push(title + ": select at least one zoom dimension.");
            const usesTrigger = zoom.visibility === "after-trigger" || zoom.auto_zoom;
            if (usesTrigger && !validTrigger(zoom.trigger)) errors.push(title + ": threshold must be a positive integer.");
            result.zoom_in_options = {
                modes: [...zoom.modes],
                visibility: zoom.visibility,
                ...(usesTrigger ? { trigger: { ...threshold(zoom.trigger), auto_zoom: zoom.auto_zoom } } : {}),
            };
        }
        return result;
    };
    const scalability = { aggregate_view: buildView(settings.aggregate, false), temporal_view: buildView(settings.temporal, true) };
    const window = settings.window;
    if (window.enabled) {
        if (!integer(window.window_size) || window.window_size > 100 || !Number.isInteger(window.window_start) || window.window_start < 0 || window.window_start > 100 - window.window_size) errors.push("Aggregate Window: size must be 1–100 and start must be 0–(100 − size).");
        scalability.aggregate_view.window_options = { window_size: window.window_size, window_start: window.window_start };
    }
    return { scalability, errors };
}

export const isSlider = id => ["single-slider", "range-slider"].includes(id);

export function supportsStrategy(id, view, strategy) {
    if (strategy === "none") return true;
    if (strategy === "blur") {
        return id === "input-text" ||
            (id === "single-slider" && view === "aggregate_view") ||
            (id === "checkbox-group" && view === "temporal_view");
    }
    if (id === "superprovenance") return view === "temporal_view" && strategy === "zoom_in";
    if (isSlider(id)) return view === "temporal_view" || strategy !== "zoom_in";
    if (view === "aggregate_view") return strategy === "clipping";
    return true;
}

export function effectiveScalability(id, scalability) {
    return Object.fromEntries(["aggregate_view", "temporal_view"].map(view => {
        const selected = scalability[view];
        const result = supportsStrategy(id, view, selected.strategy) ? { ...selected } : { strategy: "none" };
        if (isSlider(id) && selected.window_options) result.window_options = selected.window_options;
        else delete result.window_options;
        if (result.strategy === "smoothing" && view === "temporal_view") {
            if (id !== "input-text") delete result.zoom_in_options;
            const { text_mode, ...other } = result.smoothing_options;
            result.smoothing_options = id === "input-text" ? { text_mode }
                : isSlider(id) ? other : { blur_radius: other.blur_radius };
        }
        if (result.strategy === "zoom_in" && result.zoom_in_options && !isSlider(id)) result.zoom_in_options = { ...result.zoom_in_options, modes: ["interactions"] };
        return [view, result];
    }));
}

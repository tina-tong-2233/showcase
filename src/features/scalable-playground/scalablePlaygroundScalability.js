const thresholdDefaults = () => ({ automatic: true, interaction: 50, time: 3600 });
const triggerDefaults = () => ({ type: "interaction", ...thresholdDefaults() });

const viewDefaults = strategy => ({
    strategy,
    clipping: { ...thresholdDefaults(), typeByMode: {} },
    smoothing: {
        method: "savgol",
        savgol: { window_size: 5, degree: 3 },
        gaussian: { sigma: 2, truncate: 3 },
        bspline: { degree: 3, smoothing_factor: 0.5, knot_spacing: 10 },
        trigger: triggerDefaults(),
        blur_radius: 1.2,
    },
});

export const createScalabilitySettings = () => ({
    aggregate: { ...viewDefaults("none"), binWidth: 5, window: { window_size: 50, window_start: 0 } },
    temporal: {
        ...viewDefaults("zoom_in"),
        binning: { auto: true, interaction: 17, time: 170, gap: 24 },
        text: { auto: true, mode: "scatter", zoom: false },
        zoom: {
            modes: ["interactions", "values", "interactions-values"],
            visibility: "always-shown",
            auto_zoom: false,
            cross_filtering: true,
            trigger: triggerDefaults(),
        },
    },
});

const positive = value => Number.isFinite(value) && value > 0;
const integer = value => Number.isInteger(value) && value > 0;
const validTrigger = trigger => integer(trigger[trigger.type]);
const threshold = trigger => ({ type: trigger.type, threshold: trigger[trigger.type] });

// Auto-zoom can use the threshold even when the tools are visible from the start.
export const zoomUsesThreshold = zoom => zoom.visibility !== "off" && (zoom.visibility === "after-threshold" || zoom.auto_zoom);

export const clippingTriggerForMode = (clipping, mode) => ({
    ...clipping,
    type: clipping.typeByMode[mode] ?? mode,
});

export function updateBinning(bin, patch, mode, rows) {
    const next = { ...bin, ...patch };
    if (patch.auto === undefined) delete next.initialRows;
    if (patch.auto !== false || bin.initialized) return next;
    next.initialized = true;
    if (!rows?.size) return next;
    const snapshots = [...rows.values()];
    const span = Math.max(...snapshots.map(row => row.span));
    if (span > 0) {
        next[mode] = Number(span.toFixed(3));
        next.gap = Math.ceil(Math.max(...snapshots.map(row => row.gap)));
        next.initialRows = rows;
    }
    return next;
}

export function buildScalability(settings, mode = "interaction", autoRows) {
    const errors = [];
    const buildView = (view, temporal) => {
        if (temporal ? view.strategy === "window" : view.strategy === "zoom_in") return { strategy: "none" };
        const result = { strategy: view.strategy };
        const title = temporal ? "Temporal View" : "Aggregate View";
        if (view.strategy === "window") {
            const { window_size, window_start } = view.window;
            if (!integer(window_size) || window_size > 100 || !Number.isInteger(window_start) || window_start < 0 || window_start > 100 - window_size) {
                errors.push("Aggregate Window: size must be 1–100 and start must be 0–(100 − size).");
            }
            result.window_options = { window_size, window_start };
        }
        if (view.strategy === "clipping") {
            const clipping = clippingTriggerForMode(view.clipping, mode);
            const customThreshold = !clipping.automatic && validTrigger(clipping);
            if (!clipping.automatic && !customThreshold) errors.push(title + ": threshold must be a positive integer.");
            result.clipping_options = { trigger: customThreshold ? threshold(clipping) : { type: clipping.type } };
        }
        if (temporal && view.strategy === "binning") {
            const { auto, gap, [mode]: width } = view.binning;
            if (!auto && width !== 0 && !(mode === "time" ? positive(width) : integer(width))) errors.push(title + ": enter a non-negative bin width (whole interactions or seconds).");
            if (!auto && !(Number.isFinite(gap) && gap >= 0)) errors.push(title + ": maximum gap must be zero or greater.");
            result.binning_options = auto ? { auto_binning: true } : { auto_binning: false, bin_width: width, gap_px: gap };
        } else if (view.strategy === "binning") {
            const value = view.binWidth;
            if (!(Number.isFinite(value) && value >= 0)) errors.push(title + ": bin width must be zero or greater.");
            result.binning_options = { bin_width: value };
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
            // The widget API uses "none" to disable the temporal zoom tools.
            if (zoom.visibility === "off") return { strategy: "none" };
            if (!zoom.modes.length) errors.push(title + ": select at least one zoom dimension.");
            const usesTrigger = zoomUsesThreshold(zoom);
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
    if (autoRows && settings.temporal.strategy === "binning") {
        const bin = settings.temporal.binning;
        if (bin.auto && !bin.initialized) scalability.captureRows = autoRows;
        if (!bin.auto && bin.initialRows === autoRows) scalability.initialRows = autoRows;
    }
    return { scalability, errors };
}

export const isSlider = id => ["single-slider", "range-slider"].includes(id);

export function supportsStrategy(id, view, strategy) {
    if (strategy === "none") return true;
    if (strategy === "window") return view === "aggregate_view" && isSlider(id);
    if (strategy === "binning") {
        return view === "temporal_view"
            ? id === "single-select-dropdown" || id === "radiobutton-group"
            : isSlider(id) || id === "input-text";
    }
    if (id === "superprovenance") return strategy === "clipping" || strategy === "smoothing" || (view === "temporal_view" && strategy === "zoom_in");
    if (isSlider(id)) return view === "temporal_view" || strategy !== "zoom_in";
    if (view === "aggregate_view") return strategy === "clipping";
    return true;
}

export function effectiveScalability(id, scalability) {
    return Object.fromEntries(["aggregate_view", "temporal_view"].map(view => {
        const selected = scalability[view];
        const result = supportsStrategy(id, view, selected.strategy) ? { ...selected } : { strategy: "none" };
        if (result.strategy !== "window") delete result.window_options;
        if (id === "input-text") delete result.binning_options;
        if (result.strategy === "binning" && view === "temporal_view") {
            if (scalability.captureRows) result.binning_options = {
                ...result.binning_options,
                on_auto_bins: (value, row) => scalability.captureRows.set(id + ":" + value, { ...row, id }),
            };
            if (scalability.initialRows) result.binning_options = {
                ...result.binning_options,
                bin_starts: [...scalability.initialRows.values()].filter(row => row.id === id).flatMap(row => row.starts),
            };
        }
        if (result.strategy === "smoothing" && view === "temporal_view") {
            if (id !== "input-text") delete result.zoom_in_options;
            const { text_mode, ...other } = result.smoothing_options;
            result.smoothing_options = id === "input-text" ? { text_mode }
                : isSlider(id) || id === "superprovenance" ? other : { blur_radius: other.blur_radius };
        }
        if (result.strategy === "zoom_in" && result.zoom_in_options && !isSlider(id)) result.zoom_in_options = { ...result.zoom_in_options, modes: ["interactions"] };
        return [view, result];
    }));
}

import assert from "node:assert/strict";
import test from "node:test";
import {
    buildScalability,
    createScalabilitySettings,
    effectiveScalability,
    updateBinning,
} from "./scalablePlaygroundScalability.js";

function forWidget(settings, mode) {
    const { scalability, errors } = buildScalability(settings, mode);
    assert.deepEqual(errors, []);
    return id => effectiveScalability(id, scalability);
}

test("Input Text supports automatic and manual charts independently of aggregate binning", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = "binning";
    settings.temporal.strategy = "smoothing";
    for (const mode of ["auto", "scatter", "bar", "heatmap"]) {
        settings.temporal.text = { auto: mode === "auto", mode: mode === "auto" ? "bar" : mode, zoom: false };
        const text = forWidget(settings)("input-text");
        assert.deepEqual(text.aggregate_view, { strategy: "binning" });
        assert.deepEqual(text.temporal_view, { strategy: "smoothing", smoothing_options: { text_mode: mode } });
    }
});

test("text zoom stays local and other widgets keep their own smoothing options", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "smoothing";
    settings.temporal.text.zoom = true;
    settings.temporal.smoothing.method = "gaussian";
    const widget = forWidget(settings, "time");
    for (const id of ["single-slider", "range-slider", "superprovenance"]) {
        const view = widget(id).temporal_view;
        assert.equal(view.smoothing_options.method.type, "gaussian");
        assert.equal(view.smoothing_options.text_mode, undefined);
        assert.equal(view.zoom_in_options, undefined);
    }
    assert.deepEqual(widget("checkbox-group").temporal_view.smoothing_options, { blur_radius: 1.2 });
    assert.deepEqual(widget("input-text").temporal_view.zoom_in_options, { enabled: true });
});

test("slider windows coexist with temporal strategies and never reach text inputs", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = "window";
    settings.temporal.strategy = "binning";
    settings.temporal.binning.auto = false;
    const widget = forWidget(settings, "time");
    assert.deepEqual(widget("single-slider").aggregate_view.window_options, settings.aggregate.window);
    assert.deepEqual(widget("input-text").aggregate_view, { strategy: "none" });
    assert.deepEqual(widget("radiobutton-group").temporal_view.binning_options,
        { auto_binning: false, bin_width: 170, gap_px: 24 });
});

test("standard zoom preserves cross filtering and respects threshold and Off", () => {
    const settings = createScalabilitySettings();
    const { zoom } = settings.temporal;
    assert.equal(zoom.cross_filtering, true);
    zoom.visibility = "after-threshold";
    const widget = forWidget(settings);
    assert.equal(widget("input-text").temporal_view.zoom_in_options.trigger.threshold, zoom.trigger.interaction);
    assert.deepEqual(widget("single-slider").temporal_view.zoom_in_options.modes, zoom.modes);
    zoom.visibility = "off";
    assert.deepEqual(forWidget(settings)("input-text").temporal_view, { strategy: "none" });
});

test("first manual switch preserves each timeline, later switches keep custom limits", () => {
    const settings = createScalabilitySettings();
    const { temporal } = settings;
    temporal.strategy = "binning";
    const rows = new Map();
    const options = id => effectiveScalability(id, buildScalability(settings, "interaction", rows).scalability).temporal_view.binning_options;
    options("radiobutton-group").on_auto_bins("Cheese", { span: 9, gap: 2.3, starts: [1, 12] });
    options("single-select-dropdown").on_auto_bins("Paris", { span: 5, gap: 4, starts: [2, 8] });
    const change = patch => { temporal.binning = updateBinning(temporal.binning, patch, "interaction", rows); };
    change({ auto: false });
    assert.deepEqual(options("radiobutton-group"), { auto_binning: false, bin_width: 9, gap_px: 4, bin_starts: [1, 12] });
    assert.deepEqual(options("single-select-dropdown").bin_starts, [2, 8]);
    change({ interaction: 3, gap: 0 });
    change({ auto: true });
    assert.deepEqual(options("radiobutton-group"), { auto_binning: true });
    change({ auto: false });
    assert.deepEqual(options("radiobutton-group"), { auto_binning: false, bin_width: 3, gap_px: 0 });
});

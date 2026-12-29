import assert from "node:assert/strict";
import test from "node:test";
import {
    buildScalability,
    createCondition,
    createRule,
    createScalabilityAction,
    createScalabilitySettings,
    effectiveScalability,
    strategyAvailabilityMessage,
} from "./scalablePlaygroundScalability.js";

function forWidget(settings) {
    const { scalability, errors } = buildScalability(settings);
    assert.deepEqual(errors, []);
    return id => effectiveScalability(id, scalability);
}

test("Input Text falls back to None for aggregate binning and keeps temporal smoothing", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = "binning";
    settings.temporal.strategy = "smoothing";
    for (const mode of ["auto", "scatter", "bar", "heatmap"]) {
        settings.temporal.text = { auto: mode === "auto", mode: mode === "auto" ? "bar" : mode, zoom: false };
        const text = forWidget(settings)("input-text");
        assert.deepEqual(text.aggregate_view, { strategy: "none" });
        assert.deepEqual(text.temporal_view, { strategy: "smoothing", smoothing_options: { text_mode: mode } });
    }
});

test("text zoom stays local and other widgets keep their own smoothing options", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "smoothing";
    settings.temporal.text.zoom = true;
    settings.temporal.smoothing.method = "gaussian";
    const widget = forWidget(settings);
    for (const id of ["single-slider", "range-slider", "superprovenance"]) {
        const view = widget(id).temporal_view;
        assert.equal(view.smoothing_options.method.type, "gaussian");
        assert.equal(view.smoothing_options.text_mode, undefined);
        assert.equal(view.zoom_in_options, undefined);
    }
    assert.deepEqual(widget("checkbox-group").temporal_view.smoothing_options, { blur_radius: 1.2 });
    assert.deepEqual(widget("input-text").temporal_view.zoom_in_options, { enabled: true });
    assert.equal(buildScalability(settings).linkedFocus, false);
});

test("slider windows coexist with temporal strategies and never reach text inputs", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = "window";
    settings.temporal.strategy = "binning";
    const widget = forWidget(settings);
    assert.deepEqual(settings.aggregate.window, { window_size: 50, window_start: 0 });
    assert.deepEqual(createScalabilityAction("window").window, settings.aggregate.window);
    assert.deepEqual(widget("single-slider").aggregate_view.window_options, settings.aggregate.window);
    assert.deepEqual(widget("input-text").aggregate_view, { strategy: "none" });
    assert.deepEqual(widget("radiobutton-group").temporal_view.binning_options,
        { algorithm: "defined_interval", defined_bin_interval: 5 });
});

test("standard zoom preserves cross filtering and respects threshold and Off", () => {
    const settings = createScalabilitySettings();
    const { zoom } = settings.temporal;
    assert.equal(zoom.cross_filtering, true);
    assert.equal(zoom.auto_zoom, true);
    assert.equal(createScalabilityAction("zoom_in").zoom.auto_zoom, true);
    assert.equal(buildScalability(settings).linkedFocus, true);
    zoom.visibility = "after-trigger";
    const widget = forWidget(settings);
    assert.equal(widget("input-text").temporal_view.zoom_in_options.trigger.threshold, zoom.trigger.interaction);
    assert.deepEqual(widget("single-slider").temporal_view.zoom_in_options.modes, zoom.modes);
    zoom.visibility = "off";
    assert.deepEqual(forWidget(settings)("input-text").temporal_view, {
        strategy: "zoom_in", zoom_in_options: { modes: ["interactions"], visibility: "off" },
    });
    assert.equal(buildScalability(settings).linkedFocus, false);
});

test("unsupported binning falls back to None and warns only for the affected view", () => {
    const settings = createScalabilitySettings();
    for (const view of [settings.aggregate, settings.temporal]) {
        Object.assign(view, { strategy: "binning", algorithm: "quantile", binCount: 4 });
    }
    const { scalability } = buildScalability(settings);
    const widgets = ["single-slider", "range-slider", "input-text", "checkbox-group",
        "radiobutton-group", "single-select-dropdown", "multi-select-dropdown", "superprovenance"];
    const supported = {
        aggregate_view: ["single-slider", "range-slider"],
        temporal_view: ["radiobutton-group", "single-select-dropdown"],
    };
    const none = { strategy: "none" };
    for (const id of widgets) {
        const effective = effectiveScalability(id, scalability);
        const disabled = effectiveScalability(id, { aggregate_view: none, temporal_view: none });
        for (const [view, ids] of Object.entries(supported)) {
            const label = id + " " + view;
            const warning = strategyAvailabilityMessage(id, view, scalability[view]);
            if (ids.includes(id)) {
                assert.deepEqual(effective[view], { strategy: "binning", binning_options: { algorithm: "quantile", bin_count: 4 } }, label);
                assert.equal(warning, null, label);
            } else {
                assert.deepEqual(effective[view], none, label);
                assert.equal(warning, "Selected scalability strategy not supported in " + view.replace("_", " "), label);
            }
            assert.deepEqual(disabled[view], none, label);
            assert.equal(strategyAvailabilityMessage(id, view, none), null, label);
        }
    }
});

test("Composite serializes rules in precedence order and keeps a separate default", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "composite";
    const first = createRule();
    first.when = createCondition("any");
    const time = { ...createCondition(), metric: "time", value: 3600 };
    first.when.children.push(time);
    first.apply = [createScalabilityAction("zoom_in")];
    const second = createRule();
    second.apply = [createScalabilityAction("clipping")];
    settings.temporal.composite = { rules: [first, second], default: [createScalabilityAction("smoothing")] };
    const { scalability, linkedFocus, errors } = buildScalability(settings);
    assert.deepEqual(errors, []);
    const view = scalability.temporal_view;
    assert.deepEqual(view.rules.map(rule => rule.when), [
        { any: [{ interactions: { gte: 50 } }, { time: { gte: 3600 } }] },
        { interactions: { gte: 50 } },
    ]);
    assert.deepEqual(view.rules.map(rule => rule.apply[0].strategy), ["zoom_in", "clipping"]);
    assert.equal(view.default[0].strategy, "smoothing");
    assert.equal(view.default[0].smoothing_options.trigger, undefined);
    assert.equal(linkedFocus, true);
});

test("Composite drops unsupported actions without dropping the rule or text zoom action", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = settings.temporal.strategy = "composite";
    settings.aggregate.composite.default = [createScalabilityAction("window")];
    const rule = createRule();
    rule.apply = [createScalabilityAction("smoothing"), createScalabilityAction("zoom_in")];
    settings.temporal.composite.rules = [rule];
    const { scalability, errors } = buildScalability(settings);
    assert.deepEqual(errors, []);
    const { aggregate_view, temporal_view } = effectiveScalability("input-text", scalability);
    assert.deepEqual(aggregate_view.default, []);
    assert.deepEqual(temporal_view.rules[0].when, { interactions: { gte: 50 } });
    assert.deepEqual(temporal_view.rules[0].apply.map(action => action.strategy), ["zoom_in"]);
    assert.match(strategyAvailabilityMessage("input-text", "temporal_view", scalability.temporal_view), /not supported in temporal view/);
    assert.equal(strategyAvailabilityMessage("single-slider", "temporal_view", scalability.temporal_view), null);
    assert.deepEqual(effectiveScalability("single-slider", scalability).aggregate_view.default[0].window_options, settings.aggregate.window);
    settings.temporal.composite.default = [createScalabilityAction("binning")];
    assert.match(buildScalability(settings).errors[0], /strategy is not allowed/);
});

test("recording mode does not change standalone or Composite clipping triggers", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = "clipping";
    settings.temporal.strategy = "composite";
    const action = createScalabilityAction("clipping");
    action.clipping = { ...action.clipping, type: "time", automatic: false, time: 120 };
    settings.temporal.composite.default = [action];
    for (const mode of ["interaction", "time"]) {
        const { scalability, errors } = buildScalability(settings, mode);
        assert.deepEqual(errors, []);
        assert.deepEqual(scalability.aggregate_view.clipping_options.trigger, { type: "interaction" });
        assert.deepEqual(scalability.temporal_view.default[0].clipping_options.trigger, { type: "time", threshold: 120 });
    }
});

test("both views send only active BinGuru parameters and enforce positive integers", () => {
    for (const name of ["aggregate", "temporal"]) {
        const settings = createScalabilitySettings();
        const view = settings[name];
        view.strategy = "binning";
        const id = name === "aggregate" ? "range-slider" : "radiobutton-group";
        const options = () => forWidget(settings)(id)[name + "_view"].binning_options;
        assert.deepEqual(options(), { algorithm: "defined_interval", defined_bin_interval: 5 });
        for (const n of [-1, 0, 0.5, 1.5, NaN]) {
            view.definedBinInterval = n;
            assert.match(buildScalability(settings).errors[0], /interval/);
        }
        for (const algorithm of ["equal_interval", "geometric_interval", "quantile"]) {
            view.algorithm = algorithm;
            for (const n of [-1, 0, 0.5, 1.5, 101]) {
                view.binCount = n;
                assert.match(buildScalability(settings).errors[0], /bin count/);
            }
            view.binCount = 4;
            assert.deepEqual(options(), { algorithm, bin_count: 4 });
        }
        view.algorithm = "percentile";
        assert.deepEqual(options(), { algorithm: "percentile" });
    }
});

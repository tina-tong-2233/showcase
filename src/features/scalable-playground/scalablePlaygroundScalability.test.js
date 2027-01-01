import assert from "node:assert/strict";
import test from "node:test";
import {
    actionStrategies,
    buildScalability,
    canSelectActionStrategy,
    createCondition,
    createRule,
    createScalabilityAction,
    createScalabilitySettings,
    effectiveScalability,
    setSavgolWindow,
    strategyAvailabilityMessage,
    updateAppliedSettings,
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
    const text = forWidget(settings)("input-text");
    assert.deepEqual(text.aggregate_view, { strategy: "none" });
    assert.deepEqual(text.temporal_view, { strategy: "smoothing", smoothing_options: {
        method: { type: "savgol", options: { window_size: 5, degree: 3 } },
        trigger: { type: "interaction", threshold: 50 },
    } });
});

test("Temporal Savgol applies from every other strategy even with an invalid Aggregate draft", () => {
    const settings = createScalabilitySettings();
    for (const strategy of ["none", "zoom_in", "clipping", "binning", "composite"]) {
        const previous = { ...settings, temporal: { ...settings.temporal, strategy } };
        const draft = {
            aggregate: { ...settings.aggregate, strategy: "window", window: { window_size: 0, window_start: 0 } },
            temporal: { ...previous.temporal, strategy: "smoothing" },
        };
        assert.match(buildScalability(draft).errors[0], /^Aggregate View:/);
        const applied = updateAppliedSettings(previous, draft);
        assert.strictEqual(applied.aggregate, previous.aggregate);
        assert.equal(buildScalability(applied).linkedFocus, false);
        for (const widget of ["single-slider", "range-slider", "input-text"]) {
            assert.deepEqual(forWidget(applied)(widget).temporal_view.smoothing_options.method,
                { type: "savgol", options: { window_size: 5, degree: 3 } }, strategy);
        }
    }
});

test("shrinking a Savgol window keeps degree valid and invalid windows stay drafts", () => {
    const settings = createScalabilitySettings();
    const { smoothing } = settings.temporal;
    const draft = windowSize => ({ ...settings, temporal: {
        ...settings.temporal, strategy: "smoothing", smoothing: setSavgolWindow(smoothing, windowSize),
    } });
    for (const invalid of [4, NaN]) {
        const next = draft(invalid);
        assert.equal(next.temporal.smoothing.savgol.degree, 3);
        assert.strictEqual(updateAppliedSettings(settings, next), settings);
    }
    for (const [window_size, degree] of [[3, 2], [7, 3]]) {
        const applied = updateAppliedSettings(settings, draft(window_size));
        assert.deepEqual(forWidget(applied)("single-slider").temporal_view.smoothing_options.method.options,
            { window_size, degree });
    }
    assert.deepEqual(smoothing.savgol, { window_size: 5, degree: 3 });
});

test("text uses the selected temporal method and trigger without adding a zoom brush", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "smoothing";
    const smoothing = settings.temporal.smoothing;
    smoothing.trigger.type = "time";
    smoothing.trigger.time = 9;
    for (const method of ["gaussian", "savgol", "bspline"]) {
        smoothing.method = method;
        const widget = forWidget(settings);
        const expected = { method: { type: method, options: smoothing[method] }, trigger: { type: "time", threshold: 9 } };
        assert.deepEqual(widget("input-text").temporal_view, { strategy: "smoothing", smoothing_options: expected });
        for (const id of ["single-slider", "range-slider"]) {
            assert.deepEqual(widget(id).temporal_view.smoothing_options, expected);
        }
        for (const id of ["checkbox-group", "radiobutton-group", "single-select-dropdown", "multi-select-dropdown", "superprovenance"]) {
            assert.deepEqual(widget(id).temporal_view.smoothing_options, { trigger: expected.trigger, blur_radius: 5 });
        }
        assert.equal(buildScalability(settings).linkedFocus, false);
    }
});

test("Temporal Track blur preserves fractional percentages without rounding", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "smoothing";
    for (const blur_radius of [0, 0.125, 1.25]) {
        settings.temporal.smoothing.blur_radius = blur_radius;
        const widget = forWidget(settings);
        assert.equal(widget("checkbox-group").temporal_view.smoothing_options.blur_radius, blur_radius);
        assert.equal(widget("superprovenance").temporal_view.smoothing_options.blur_radius, blur_radius);
    }
    settings.temporal.smoothing.blur_radius = -0.125;
    assert.match(buildScalability(settings).errors[0], /blur must be zero or greater/);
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
    assert.deepEqual(widget("radiobutton-group").temporal_view.binning_options, { auto_binning: true });
    assert.deepEqual(widget("superprovenance").temporal_view, { strategy: "binning", binning_options: { auto_binning: true } });
});

test("standard zoom preserves cross filtering and respects threshold and Off", () => {
    const settings = createScalabilitySettings();
    const { zoom } = settings.temporal;
    assert.equal(zoom.cross_filtering, true);
    assert.equal(zoom.auto_zoom, true);
    assert.equal(createScalabilityAction("zoom_in").zoom.auto_zoom, true);
    assert.equal(buildScalability(settings).linkedFocus, true);
    zoom.cross_filtering = false;
    assert.equal(buildScalability(settings).linkedFocus, false);
    zoom.cross_filtering = true;
    for (const strategy of ["none", "clipping", "smoothing", "binning"]) {
        settings.temporal.strategy = strategy;
        assert.equal(buildScalability(settings).linkedFocus, false, strategy);
    }
    settings.temporal.strategy = "zoom_in";
    zoom.visibility = "after-trigger";
    assert.equal(buildScalability(settings).linkedFocus, true);
    const widget = forWidget(settings);
    assert.equal(widget("input-text").temporal_view.zoom_in_options.trigger.threshold, zoom.trigger.interaction);
    assert.deepEqual(widget("single-slider").temporal_view.zoom_in_options.modes, zoom.modes);
    zoom.visibility = "off";
    assert.deepEqual(forWidget(settings)("input-text").temporal_view, {
        strategy: "zoom_in", zoom_in_options: { modes: ["interactions"], visibility: "off" },
    });
    assert.equal(buildScalability(settings).linkedFocus, false);
});

test("Auto binning ignores inactive manual inputs and retains the selected algorithm", () => {
    const settings = createScalabilitySettings();
    Object.assign(settings.temporal, { strategy: "binning", algorithm: "quantile", binCount: NaN });
    for (const id of ["single-slider", "range-slider", "input-text", "checkbox-group", "multi-select-dropdown", "radiobutton-group", "single-select-dropdown"]) {
        assert.deepEqual(forWidget(settings)(id).temporal_view.binning_options, { auto_binning: true });
    }
    settings.temporal.autoBinning = false;
    assert.match(buildScalability(settings).errors[0], /bin count/);
    settings.temporal.binCount = 6;
    assert.deepEqual(forWidget(settings)("input-text").temporal_view.binning_options, { algorithm: "quantile", bin_count: 6 });
});

test("unsupported binning falls back to None and warns only for the affected view", () => {
    const settings = createScalabilitySettings();
    for (const view of [settings.aggregate, settings.temporal]) {
        Object.assign(view, { strategy: "binning", autoBinning: false, algorithm: "quantile", binCount: 4 });
    }
    const { scalability } = buildScalability(settings);
    const widgets = ["single-slider", "range-slider", "input-text", "checkbox-group",
        "radiobutton-group", "single-select-dropdown", "multi-select-dropdown", "superprovenance"];
    const supported = {
        aggregate_view: ["single-slider", "range-slider"],
        temporal_view: widgets,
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
    const { scalability, errors } = buildScalability(settings);
    assert.deepEqual(errors, []);
    const view = scalability.temporal_view;
    assert.deepEqual(view.rules.map(rule => rule.when), [
        { any: [{ interactions: { gte: 50 } }, { time: { gte: 3600 } }] },
        { interactions: { gte: 50 } },
    ]);
    assert.deepEqual(view.rules.map(rule => rule.apply[0].strategy), ["zoom_in", "clipping"]);
    assert.equal(view.default[0].strategy, "smoothing");
    assert.deepEqual(view.default[0].smoothing_options.trigger, { type: "interaction", threshold: 50 });
});

test("Composite cross filtering requires the temporal toggle and a visible Zoom In action", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "composite";
    assert.equal(buildScalability(settings).linkedFocus, false);

    const rule = createRule();
    const ruleZoom = createScalabilityAction("zoom_in");
    rule.apply = [ruleZoom];
    settings.temporal.composite.rules = [rule];
    assert.equal(buildScalability(settings).linkedFocus, true);

    ruleZoom.zoom.visibility = "off";
    assert.equal(buildScalability(settings).linkedFocus, false);

    settings.temporal.composite.default = [createScalabilityAction("zoom_in")];
    assert.equal(buildScalability(settings).linkedFocus, true);

    settings.temporal.zoom.cross_filtering = false;
    assert.equal(buildScalability(settings).linkedFocus, false);
});

test("Composite drops unsupported actions without dropping the rule or supported text actions", () => {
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
    assert.deepEqual(temporal_view.rules[0].apply.map(action => action.strategy), ["smoothing", "zoom_in"]);
    assert.match(strategyAvailabilityMessage("input-text", "aggregate_view", scalability.aggregate_view), /not supported in aggregate view/);
    assert.equal(strategyAvailabilityMessage("input-text", "temporal_view", scalability.temporal_view), null);
    assert.equal(strategyAvailabilityMessage("single-slider", "temporal_view", scalability.temporal_view), null);
    assert.deepEqual(effectiveScalability("single-slider", scalability).aggregate_view.default[0].window_options, settings.aggregate.window);
    settings.temporal.composite.default = [createScalabilityAction("window")];
    assert.match(buildScalability(settings).errors[0], /strategy is not allowed/);
});

test("Input Text keeps temporal smoothing options with Clipping and Zoom In in Composite branches", () => {
    const settings = createScalabilitySettings();
    settings.temporal.strategy = "composite";
    const rule = createRule();
    const smoothing = createScalabilityAction("smoothing");
    Object.assign(smoothing.smoothing, { method: "gaussian", gaussian: { sigma: 3, truncate: 2 } });
    Object.assign(smoothing.smoothing.trigger, { type: "time", time: 120 });
    rule.apply = [createScalabilityAction("clipping"), smoothing, createScalabilityAction("zoom_in")];
    settings.temporal.composite = { rules: [rule], default: [smoothing] };

    const { temporal_view } = forWidget(settings)("input-text");
    const [clipping, textSmoothing, zoom] = temporal_view.rules[0].apply;
    assert.equal(clipping.strategy, "clipping");
    assert.deepEqual(textSmoothing, {
        strategy: "smoothing",
        smoothing_options: {
            method: { type: "gaussian", options: { sigma: 3, truncate: 2 } },
            trigger: { type: "time", threshold: 120 },
        },
    });
    assert.equal(zoom.strategy, "zoom_in");
    assert.deepEqual(zoom.zoom_in_options.modes, ["interactions"]);
    assert.deepEqual(temporal_view.default, [textSmoothing]);
});

test("Composite serializes Binning per branch with Clipping, Zoom In, and Window", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = settings.temporal.strategy = "composite";
    const automatic = createScalabilityAction("binning");
    const manual = { ...createScalabilityAction("binning"), autoBinning: false, algorithm: "quantile", binCount: 4 };
    const rule = createRule();
    rule.apply = [createScalabilityAction("clipping"), manual, createScalabilityAction("zoom_in")];
    settings.temporal.composite.rules = [rule];
    settings.temporal.composite.default = [automatic];
    settings.aggregate.composite.default = [createScalabilityAction("clipping"), createScalabilityAction("binning"), createScalabilityAction("window")];

    const { scalability, errors } = buildScalability(settings);
    assert.deepEqual(errors, []);
    assert.deepEqual(scalability.temporal_view.rules[0].apply.map(action => action.strategy), ["clipping", "binning", "zoom_in"]);
    assert.deepEqual(scalability.temporal_view.rules[0].apply[1], { strategy: "binning", binning_options: { algorithm: "quantile", bin_count: 4 } });
    assert.deepEqual(scalability.temporal_view.default, [{ strategy: "binning", binning_options: { auto_binning: true } }]);
    assert.deepEqual(scalability.aggregate_view.default.map(action => action.strategy), ["clipping", "binning", "window"]);
    assert.deepEqual(scalability.aggregate_view.default[1].binning_options, { algorithm: "defined_interval", defined_bin_interval: 5 });

    manual.binCount = 101;
    assert.match(buildScalability(settings).errors[0], /Temporal View \/ Rule 1 \/ Apply \/ Action 2: bin count/);
});

test("Composite only blocks Binning and Smoothing in the same branch", () => {
    const applied = createScalabilitySettings();
    for (const [view, temporal] of [["temporal", true], ["aggregate", false]]) {
        const settings = createScalabilitySettings();
        settings[view].strategy = "composite";
        const rule = createRule();
        const binning = createScalabilityAction("binning");
        const smoothing = createScalabilityAction("smoothing");
        const clipping = createScalabilityAction("clipping");
        const viewport = createScalabilityAction(temporal ? "zoom_in" : "window");
        assert.equal(canSelectActionStrategy("smoothing", [binning]), false);
        assert.equal(canSelectActionStrategy("binning", [smoothing]), false);
        assert.equal(canSelectActionStrategy("smoothing", [binning], binning.id), true);
        assert.equal(canSelectActionStrategy("binning", [binning, clipping], clipping.id), false);
        assert.equal(actionStrategies(temporal).some(strategy => canSelectActionStrategy(strategy, [binning, clipping, viewport])), false);

        settings[view].composite.rules = [rule];
        settings[view].composite.default = [smoothing];
        rule.apply = [binning];
        assert.deepEqual(buildScalability(settings).errors, []);
        rule.apply = [binning, smoothing];
        assert.match(buildScalability(settings).errors[0], /Rule 1 \/ Apply \/ Action 2: Binning and Smoothing/);
        assert.equal(updateAppliedSettings(applied, settings)[view], applied[view]);
        rule.apply = [];
        settings[view].composite.default = [smoothing, binning];
        assert.match(buildScalability(settings).errors[0], /Default \/ Action 2: Binning and Smoothing/);
    }
});

test("Composite Binning follows the widget support matrix without removing other actions", () => {
    const settings = createScalabilitySettings();
    settings.aggregate.strategy = settings.temporal.strategy = "composite";
    settings.temporal.composite.default = [createScalabilityAction("binning"), createScalabilityAction("zoom_in")];
    const temporalRule = createRule();
    temporalRule.apply = [createScalabilityAction("binning"), createScalabilityAction("clipping")];
    settings.temporal.composite.rules = [temporalRule];
    const rule = createRule();
    rule.apply = [createScalabilityAction("clipping"), createScalabilityAction("binning"), createScalabilityAction("window")];
    settings.aggregate.composite.rules = [rule];
    const { scalability } = buildScalability(settings);
    for (const id of ["single-slider", "range-slider", "input-text", "checkbox-group", "radiobutton-group", "single-select-dropdown", "multi-select-dropdown", "superprovenance"]) {
        const slider = id.endsWith("-slider");
        const effective = effectiveScalability(id, scalability);
        assert.deepEqual(effective.temporal_view.default.map(action => action.strategy), slider ? ["zoom_in"] : ["binning", "zoom_in"], id);
        assert.deepEqual(effective.temporal_view.rules[0].apply.map(action => action.strategy), slider ? ["clipping"] : ["binning", "clipping"], id);
        assert.deepEqual(effective.aggregate_view.rules[0].when, { interactions: { gte: 50 } }, id);
        assert.deepEqual(effective.aggregate_view.rules[0].apply.map(action => action.strategy), slider ? ["clipping", "binning", "window"] : ["clipping"], id);
        assert.equal(Boolean(strategyAvailabilityMessage(id, "temporal_view", scalability.temporal_view)), slider, id);
        assert.equal(Boolean(strategyAvailabilityMessage(id, "aggregate_view", scalability.aggregate_view)), !slider, id);
    }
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
        view.autoBinning = false;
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

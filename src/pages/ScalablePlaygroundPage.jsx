import { cloneElement, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

import {
    CheckboxGroup,
    InputText,
    MultiSelectDropdown,
    ProvenanceProvider,
    RadioGroup,
    Rangeslider,
    SingleSelectDropdown,
    Singleslider,
    SuperProvenanceWidget,
    useProvenance,
} from "provenance-widgets";

import ScalablePlaygroundSettings from "../features/scalable-playground/ScalablePlaygroundSettings";
import { buildScalability, createScalabilitySettings, effectiveScalability, strategyAvailabilityMessage, updateAppliedSettings } from "../features/scalable-playground/scalablePlaygroundScalability";
import { createSuperHistoryImporter } from "../features/scalable-playground/scalablePlaygroundSuperHistory";
import WidgetCard from "../components/WidgetCard";

import { createSimulatedProvenance, MAX_SIMULATED_INTERACTIONS } from "../data/scalablePlaygroundFixtures";

const cityOptions = [
    { label: "New York", value: "New York" },
    { label: "London", value: "London" },
    { label: "Paris", value: "Paris" },
    { label: "Mumbai", value: "Mumbai" },
];

const toppingOptions = [
    { label: "Cheese", value: "Cheese" },
    { label: "Mushroom", value: "Mushroom" },
    { label: "Peppers", value: "Peppers" },
];

const meatOptions = [
    { label: "Chicken", value: "Chicken" },
    { label: "Beef", value: "Beef" },
    { label: "Lamb", value: "Lamb" },
];

const singleSliderOptions = {
    floor: 0,
    ceil: 100,
    showTicks: true,
    tickStep: 5,
};

const rangeSliderOptions = {
    floor: 0,
    ceil: 100,
    showTicks: true,
    tickStep: 15,
};

const provenanceComponents = [
    "single-slider",
    "range-slider",
    "input-text",
    "checkbox-group",
    "radiobutton-group",
    "single-select-dropdown",
    "multi-select-dropdown",
];

const ScalabilityContext = createContext(null);

function ScalableWidgetCard({ id, title, children }) {
    const scalability = useContext(ScalabilityContext);
    const widgetId = id.replace(/^scalable-/, "");
    const container = useRef(null);
    const [view, setView] = useState(null);
    const effective = useMemo(() => effectiveScalability(widgetId, scalability), [widgetId, scalability]);

    useEffect(() => {
        const readView = () => {
            const state = container.current?.querySelector(".provenance-button")?.dataset.provenanceState;
            setView(state === "temporal" ? "temporal_view" : state === "aggregate" ? "aggregate_view" : null);
        };
        const observer = new MutationObserver(readView);
        observer.observe(container.current, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-provenance-state"] });
        const handleView = event => { if (event.detail?.target === id) queueMicrotask(readView); };
        const events = ["provenance-timeline-toggle", "provenance-dropdown-toggle", "provenance-timeline-visibility", "provenance-dropdown-visibility", "provenance-panel-visibility"];
        events.forEach(event => window.addEventListener(event, handleView));
        readView();
        return () => {
            observer.disconnect();
            events.forEach(event => window.removeEventListener(event, handleView));
        };
    }, [id]);

    const showAggregateWarning = view === "aggregate_view" || scalability.aggregate_view.strategy === "smoothing";
    const aggregateWarning = showAggregateWarning && strategyAvailabilityMessage(widgetId, "aggregate_view", scalability.aggregate_view);
    const temporalWarning = view === "temporal_view" && strategyAvailabilityMessage(widgetId, view, scalability[view]);
    return <div ref={container}>
        <WidgetCard id={id} title={title}>
            {cloneElement(children, { scalability: effective })}
            {aggregateWarning && <div className="scalable-playground-page__strategy-alert" role="status">{aggregateWarning}</div>}
            {temporalWarning && <div className="scalable-playground-page__strategy-alert" role="status">{temporalWarning}</div>}
        </WidgetCard>
    </div>;
}

function ScalableSuperBoundary({ id, components, scalability, provenances, children }) {
    const container = useRef(null);
    const [registeredComponents] = useProvenance();
    const [importHistory] = useState(createSuperHistoryImporter);
    const [temporalHistoryVisible, setTemporalHistoryVisible] = useState(false);
    const [superWidgetWidth, setSuperWidgetWidth] = useState();
    const strategyAlertStyle = { width: superWidgetWidth, maxWidth: "100%" };
    const effective = useMemo(() => effectiveScalability("superprovenance", scalability), [scalability]);
    const unavailable = strategyAvailabilityMessage("superprovenance", "temporal_view", scalability.temporal_view);
    const aggregateUnavailable = strategyAvailabilityMessage("superprovenance", "aggregate_view", scalability.aggregate_view);
    useEffect(() => {
        importHistory(registeredComponents.get(id), provenances);
    }, [id, registeredComponents, provenances, importHistory]);
    useEffect(() => {
        const readView = () => {
            const temporal = container.current?.querySelector("[data-provenance-super-temporal]");
            setTemporalHistoryVisible(Boolean(temporal && !temporal.closest("[hidden]")));
        };
        const observer = new MutationObserver(readView);
        observer.observe(container.current, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
        const aggregate = container.current.querySelector("[data-provenance-aggregate-view]");
        const readWidth = () => setSuperWidgetWidth(
            aggregate.getBoundingClientRect().right - container.current.getBoundingClientRect().left
        );
        const resizeObserver = new ResizeObserver(readWidth);
        if (aggregate) {
            readWidth();
            resizeObserver.observe(aggregate);
            resizeObserver.observe(container.current);
        }
        readView();
        return () => {
            observer.disconnect();
            resizeObserver.disconnect();
        };
    }, []);
    return <div ref={container}>
        <SuperProvenanceWidget id={id} components={components} scalability={effective} default>
            {aggregateUnavailable && <div className="scalable-playground-page__strategy-alert" style={strategyAlertStyle} role="status">{aggregateUnavailable}</div>}
            {temporalHistoryVisible && unavailable && <div className="scalable-playground-page__strategy-alert" style={strategyAlertStyle} role="status">{unavailable}</div>}
            {children}
        </SuperProvenanceWidget>
    </div>;
}

function ScalableWidgets({ provenanceMode = "interaction", idPrefix = "", provenances = {}, scalability }) {
    const latestValue = id => provenances[id]?.data.at(-1)?.value;
    const [checkboxSelection, setCheckboxSelection] = useState(() => latestValue("checkbox-group") ?? ["Chicken", "Beef"]);
    const [inputValue, setInputValue] = useState(() => latestValue("input-text") ?? "");
    const [ingredient, setIngredient] = useState(() => latestValue("radiobutton-group")?.[0] ?? "Cheese");
    const [singleSliderValue, setSingleSliderValue] = useState(() => latestValue("single-slider")?.[0] ?? 25);
    const [rangeSliderValue, setRangeSliderValue] = useState(() => latestValue("range-slider") ?? [0, 100]);
    const [city, setCity] = useState(() => cityOptions.find(option => option.value === latestValue("single-select-dropdown")?.[0]) ?? cityOptions[0]);
    const [cities, setCities] = useState(() => {
        const selected = latestValue("multi-select-dropdown");
        return selected ? cityOptions.filter(option => selected.includes(option.value)) : cityOptions.slice(0, 2);
    });

    return (
        <ScalableSuperBoundary
            scalability={scalability}
            provenances={provenances}
            id={`${idPrefix}superprovenance`}
            components={provenanceComponents.map(id => `${idPrefix}${id}`)}
        >
            <ScalabilityContext.Provider value={scalability}>
            <div className="playground-grid">
                <ScalableWidgetCard
                    id={`${idPrefix}checkbox-group`}
                    title="Checkbox Group"
                >
                    <CheckboxGroup
                        id={`${idPrefix}checkbox-group`}
                        provenance={provenances["checkbox-group"]}
                        data={meatOptions}
                        optionLabel="label"
                        optionValue="value"
                        selected={checkboxSelection}
                        onSelectedChange={setCheckboxSelection}
                        dataLabel="Meat"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>

                <ScalableWidgetCard id={`${idPrefix}input-text`} title="Input Text">
                    <InputText
                        id={`${idPrefix}input-text`}
                        provenance={provenances["input-text"]}
                        placeholder="Search and press Enter"
                        value={inputValue}
                        onChange={setInputValue}
                        dataLabel="Search"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>

                <ScalableWidgetCard
                    id={`${idPrefix}radiobutton-group`}
                    title="Radiobutton Group"
                >
                    <RadioGroup
                        id={`${idPrefix}radiobutton-group`}
                        provenance={provenances["radiobutton-group"]}
                        data={toppingOptions}
                        optionLabel="label"
                        optionValue="value"
                        selected={ingredient}
                        onSelectedChange={setIngredient}
                        dataLabel="Pizza topping"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>

                <ScalableWidgetCard
                    id={`${idPrefix}single-slider`}
                    title="Single Slider"
                >
                    <Singleslider
                        id={`${idPrefix}single-slider`}
                        provenance={provenances["single-slider"]}
                        value={singleSliderValue}
                        onChange={setSingleSliderValue}
                        options={singleSliderOptions}
                        dataLabel="Single value"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>

                <ScalableWidgetCard
                    id={`${idPrefix}single-select-dropdown`}
                    title="Single Select Dropdown"
                >
                    <SingleSelectDropdown
                        id={`${idPrefix}single-select-dropdown`}
                        provenance={provenances["single-select-dropdown"]}
                        options={cityOptions}
                        optionLabel="label"
                        dataKey="value"
                        selected={city}
                        onSelectedChange={setCity}
                        filter
                        showClear
                        dataLabel="City"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>

                <ScalableWidgetCard
                    id={`${idPrefix}multi-select-dropdown`}
                    title="Multi Select Dropdown"
                >
                    <MultiSelectDropdown
                        id={`${idPrefix}multi-select-dropdown`}
                        provenance={provenances["multi-select-dropdown"]}
                        options={cityOptions}
                        optionLabel="label"
                        dataKey="value"
                        selected={cities}
                        onSelectedChange={setCities}
                        filter
                        showClear
                        dataLabel="Cities"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>

                <ScalableWidgetCard id={`${idPrefix}range-slider`} title="Range Slider">
                    <Rangeslider
                        id={`${idPrefix}range-slider`}
                        provenance={provenances["range-slider"]}
                        value={rangeSliderValue}
                        onChange={setRangeSliderValue}
                        options={rangeSliderOptions}
                        dataLabel="Range"
                        mode={provenanceMode}
                    />
                </ScalableWidgetCard>
            </div>
            </ScalabilityContext.Provider>
        </ScalableSuperBoundary>
    );
}

export default function ScalablePlaygroundPage() {
    const [mode, setMode] = useState("interaction");
    const [settings, setSettings] = useState(createScalabilitySettings);
    const [appliedSettings, setAppliedSettings] = useState(settings);
    const [selectedCount, setSelectedCount] = useState(0);
    const [simulation, setSimulation] = useState(() => createSimulatedProvenance(0));
    const { scalability, linkedFocus } = useMemo(() => buildScalability(appliedSettings), [appliedSettings]);
    const { errors, linkedFocus: requestedLinkedFocus } = buildScalability(settings);
    const changeSettings = next => {
        setSettings(next);
        setAppliedSettings(previous => updateAppliedSettings(previous, next));
    };
    const toggleMode = () => setMode(mode === "time" ? "interaction" : "time");
    const [loading, setLoading] = useState(false);
    const [applyError, setApplyError] = useState(false);
    const applyFrame = useRef(null);
    const hasPendingChanges = selectedCount !== simulation.count;
    const showScalabilityWarning = selectedCount > 100;
    const formattedSelection = selectedCount.toLocaleString("en-US");

    useEffect(() => () => window.cancelAnimationFrame(applyFrame.current), []);

    const selectInteractions = count => {
        setSelectedCount(count);
        setApplyError(false);
    };

    const applyInteractions = () => {
        if (loading || !hasPendingChanges) return;
        setApplyError(false);
        setLoading(true);
        applyFrame.current = window.requestAnimationFrame(() => {
            applyFrame.current = window.requestAnimationFrame(() => {
                try {
                    setSimulation(createSimulatedProvenance(selectedCount, { mode }));
                } catch (error) {
                    console.error("Could not generate simulated interactions", error);
                    setApplyError(true);
                } finally {
                    setLoading(false);
                }
            });
        });
    };

    const widgets = useMemo(() => (
        <ScalableWidgets
            scalability={scalability}
            key={simulation.count}
            provenanceMode={mode}
            idPrefix="scalable-"
            provenances={simulation.provenances}
        />
    ), [mode, simulation, scalability]);

    return (
        <section className="case-study-page scalable-playground-page">
            <h1>Playground: Scalability</h1>
            <div className="case-study-layout">
                <aside className="case-study-panel" aria-label="Scalability parameters">
                    <h2>Control Panel</h2>
                    <div className="case-study-panel__content">
                        <div className="case-control">
                            <div className="scalable-playground-page__mode">
                                <span>Interaction</span>
                                <button
                                    className="scalable-playground-page__switch"
                                    type="button"
                                    role="switch"
                                    aria-label="Time recording mode"
                                    aria-checked={mode === "time"}
                                    onClick={toggleMode}
                                ><span /></button>
                                <span>Time</span>
                            </div>
                        </div>
                        <div className="case-control scalable-playground-page__count-control">
                            <div className="scalable-playground-page__applied-count" role="status">
                                Interactions Applied: <strong>{simulation.count.toLocaleString("en-US")}</strong> per widget
                            </div>
                            <div className="scalable-playground-page__count-selection" aria-hidden="true">{formattedSelection}</div>
                            <input
                                className="scalable-playground-page__count"
                                id="scale-count"
                                type="range"
                                min="0"
                                max={MAX_SIMULATED_INTERACTIONS}
                                step="50"
                                value={selectedCount}
                                disabled={loading}
                                onChange={event => selectInteractions(event.currentTarget.valueAsNumber)}
                            />
                            <div className="scalable-playground-page__range-labels"><span>0</span><span>{MAX_SIMULATED_INTERACTIONS.toLocaleString("en-US")}</span></div>
                            <div className="scalable-playground-page__count-presets" role="group" aria-label="Interaction count shortcuts">
                                {[50, 100, 200, 500, 1000, 10000].map(count => (
                                    <button
                                        key={count}
                                        type="button"
                                        disabled={loading}
                                        aria-pressed={selectedCount === count}
                                        onClick={() => selectInteractions(count)}
                                    >{count.toLocaleString("en-US")}</button>
                                ))}
                            </div>
                            {showScalabilityWarning && <div className="alert alert-warning" role="alert">
                                Caution: Selecting a large number of interactions can cause lagging. Either set a suitable scalability strategy, or reduce the number of interactions for a good user experience. 
                            </div>}
                            {applyError && <div className="scalable-playground-page__count-error" role="alert">
                                Couldn’t apply. Try again.
                            </div>}
                            <button
                                className="scalable-playground-page__confirm-count"
                                type="button"
                                disabled={loading || !hasPendingChanges}
                                onClick={applyInteractions}
                            >{loading ? "Applying…" : "Confirm"}</button>
                        </div>
                        <ScalablePlaygroundSettings value={settings} onChange={changeSettings} errors={errors} mode={mode} />
                    </div>
                </aside>
                <section className="case-study-visualization" aria-label="Widget playground">
                    <h2>Super Provenance Widgets</h2>
                    <div className="case-study-visualization__canvas" aria-busy={loading}>
                        {loading && <div role="status">Loading…</div>}
                        <ProvenanceProvider crossFilter={linkedFocus && requestedLinkedFocus}>
                            {widgets}
                        </ProvenanceProvider>
                    </div>
                </section>
            </div>
        </section>
    );
}

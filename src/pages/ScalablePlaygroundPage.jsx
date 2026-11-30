import { useEffect, useMemo, useRef, useState } from "react";

import {
    CheckboxGroup,
    InputText,
    MultiSelectDropdown,
    RadioGroup,
    Rangeslider,
    SingleSelectDropdown,
    Singleslider,
} from "provenance-widgets";

import { SuperProvenanceBoundary } from "../components/SuperProvenanceBoundary";
import WidgetCard from "../components/WidgetCard";

import { createSimulatedProvenance } from "../data/scalablePlaygroundFixtures";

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

function ScalableWidgets({ provenanceMode = "interaction", idPrefix = "", provenances = {} }) {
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
        <SuperProvenanceBoundary
            id={`${idPrefix}superprovenance`}
            components={provenanceComponents.map(id => `${idPrefix}${id}`)}
        >
            <div className="playground-grid">
                <WidgetCard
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
                </WidgetCard>

                <WidgetCard id={`${idPrefix}input-text`} title="Input Text">
                    <InputText
                        id={`${idPrefix}input-text`}
                        provenance={provenances["input-text"]}
                        placeholder="Search and press Enter"
                        value={inputValue}
                        onChange={setInputValue}
                        dataLabel="Search"
                        mode={provenanceMode}
                    />
                </WidgetCard>

                <WidgetCard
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
                </WidgetCard>

                <WidgetCard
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
                </WidgetCard>

                <WidgetCard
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
                </WidgetCard>

                <WidgetCard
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
                </WidgetCard>

                <WidgetCard id={`${idPrefix}range-slider`} title="Range Slider">
                    <Rangeslider
                        id={`${idPrefix}range-slider`}
                        provenance={provenances["range-slider"]}
                        value={rangeSliderValue}
                        onChange={setRangeSliderValue}
                        options={rangeSliderOptions}
                        dataLabel="Range"
                        mode={provenanceMode}
                    />
                </WidgetCard>
            </div>
        </SuperProvenanceBoundary>
    );
}

function Field({ label, children }) {
    return (
        <label className="scalable-playground-page__field">
            <span className="scalable-playground-page__field-label">{label}</span>
            {children}
        </label>
    );
}

function NumberField({ label, value, min = 1, max, step = 1 }) {
    return (
        <Field label={label}>
            <input type="number" defaultValue={value} min={min} max={max} step={step} />
        </Field>
    );
}

function TriggerFields({ automatic = false }) {
    const [trigger, setTrigger] = useState("interaction");
    const [thresholdMode, setThresholdMode] = useState("auto");
    return (
        <div className="scalable-playground-page__parameter-branch">
            <Field label="Trigger">
                <select value={trigger} onChange={event => setTrigger(event.target.value)}>
                    <option value="interaction">Interaction count</option>
                    <option value="time">Elapsed time</option>
                </select>
            </Field>
            {automatic && (
                <Field label="Threshold">
                    <select value={thresholdMode} onChange={event => setThresholdMode(event.target.value)}>
                        <option value="auto">Auto · based on widget width</option>
                        <option value="manual">Custom threshold</option>
                    </select>
                </Field>
            )}
            {(!automatic || thresholdMode === "manual") && (
                <NumberField key={trigger} label={trigger === "time" ? "Threshold · seconds" : "Threshold · interactions"} value={trigger === "time" ? 3600 : 50} />
            )}
        </div>
    );
}

function SmoothingFields({ temporal }) {
    const [method, setMethod] = useState("savgol");
    return (
        <div className="scalable-playground-page__parameter-branch">
            <Field label="Smoothing method">
                <select value={method} onChange={event => setMethod(event.target.value)}>
                    <option value="savgol">Savitzky–Golay</option>
                    <option value="gaussian">Gaussian</option>
                    <option value="bspline">B-spline</option>
                </select>
            </Field>
            <div className="scalable-playground-page__field-pair" key={method}>
                {method === "savgol" && <>
                    <NumberField label="Window size" value={5} min={3} step={2} />
                    <NumberField label="Degree" value={3} />
                </>}
                {method === "gaussian" && <>
                    <NumberField label="Sigma" value={2} step={0.1} min={0.1} />
                    <NumberField label="Truncate" value={3} step={0.1} min={0.1} />
                </>}
                {method === "bspline" && <>
                    <NumberField label="Degree" value={3} max={5} />
                    <NumberField label="Strength" value={0.5} min={0} max={1} step={0.1} />
                    <NumberField label="Knot spacing" value={10} />
                </>}
            </div>
            <TriggerFields />
            {temporal && <NumberField label="Track blur · %" value={1.2} min={0} step={0.1} />}
        </div>
    );
}

function ZoomFields() {
    const [visibility, setVisibility] = useState("all-active");
    const [autoZoom, setAutoZoom] = useState(false);
    return (
        <div className="scalable-playground-page__parameter-branch">
            <fieldset className="scalable-playground-page__checkboxes">
                <legend>Zoom dimensions</legend>
                <label><input type="checkbox" defaultChecked /> Interactions</label>
                <label><input type="checkbox" defaultChecked /> Values</label>
                <label><input type="checkbox" defaultChecked /> Interactions + values</label>
            </fieldset>
            <Field label="Tool visibility">
                <select value={visibility} onChange={event => setVisibility(event.target.value)}>
                    <option value="all-active">Always visible</option>
                    <option value="after-trigger">After trigger</option>
                    <option value="off">Off</option>
                </select>
            </Field>
            {visibility !== "off" && <label className="scalable-playground-page__check-row">
                <input type="checkbox" checked={autoZoom} onChange={event => setAutoZoom(event.target.checked)} />
                Automatically zoom on trigger
            </label>}
            {visibility !== "off" && (visibility === "after-trigger" || autoZoom) && <TriggerFields />}
        </div>
    );
}

function SettingsSection({ title, children }) {
    return (
        <details className="scalable-playground-page__section">
            <summary>{title}</summary>
            <div className="scalable-playground-page__section-body">{children}</div>
        </details>
    );
}

function ViewSettings({ temporal = false }) {
    const [strategy, setStrategy] = useState(temporal ? "zoom_in" : "none");
    return (
        <SettingsSection title={temporal ? "Temporal View" : "Aggregate View"}>
            <Field label="Strategy">
                <select value={strategy} onChange={event => setStrategy(event.target.value)}>
                    <option value="none">None</option>
                    {temporal && <option value="zoom_in">Zoom In</option>}
                    <option value="clipping">Clipping</option>
                    <option value="smoothing">Smoothing</option>
                </select>
            </Field>
            {strategy === "clipping" && <TriggerFields automatic />}
            {strategy === "smoothing" && <SmoothingFields temporal={temporal} />}
            {strategy === "zoom_in" && <ZoomFields />}
        </SettingsSection>
    );
}

function WindowSettings() {
    const [enabled, setEnabled] = useState(false);
    return (
        <SettingsSection title="Aggregate Window">
            <div className="scalable-playground-page__toggle-row">
                <span>Enable window</span>
                <button className="scalable-playground-page__switch" type="button" role="switch" aria-label="Enable aggregate window" aria-checked={enabled} onClick={() => setEnabled(!enabled)}><span /></button>
            </div>
            {enabled && <div className="scalable-playground-page__field-pair scalable-playground-page__parameter-branch">
                <NumberField label="Window size" value={100} max={100} />
                <NumberField label="Window start" value={0} min={0} max={99} />
            </div>}
        </SettingsSection>
    );
}

export default function ScalablePlaygroundPage() {
    const [mode, setMode] = useState("interaction");
    const [interactions, setInteractions] = useState(0);
    const [simulation, setSimulation] = useState(() => createSimulatedProvenance(0));
    const [loading, setLoading] = useState(false);
    const appliedCount = useRef(0);
    const pendingCount = useRef(null);
    const timer = useRef(null);

    useEffect(() => () => window.clearTimeout(timer.current), []);

    const commitInteractions = event => {
        const count = Number(event.currentTarget.value);
        if (count === pendingCount.current || (pendingCount.current === null && count === appliedCount.current)) return;
        window.clearTimeout(timer.current);
        if (count === appliedCount.current) {
            pendingCount.current = null;
            setLoading(false);
            return;
        }
        pendingCount.current = count;
        setLoading(true);
        timer.current = window.setTimeout(() => {
            setSimulation(createSimulatedProvenance(count, { mode }));
            appliedCount.current = count;
            pendingCount.current = null;
            setLoading(false);
        }, 0);
    };

    const cancelInteractions = () => {
        window.clearTimeout(timer.current);
        pendingCount.current = null;
        setInteractions(appliedCount.current);
        setLoading(false);
    };

    const widgets = useMemo(() => (
        <ScalableWidgets
            key={simulation.count}
            provenanceMode={mode}
            idPrefix="scalable-"
            provenances={simulation.provenances}
        />
    ), [mode, simulation]);

    return (
        <section className="case-study-page scalable-playground-page">
            <h1>Scalable Playground</h1>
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
                                    onClick={() => setMode(mode === "time" ? "interaction" : "time")}
                                ><span /></button>
                                <span>Time</span>
                            </div>
                        </div>
                        <div className="case-control">
                            <label htmlFor="scale-count" className="scalable-playground-page__count-label">
                                Interactions
                                <output htmlFor="scale-count">{interactions.toLocaleString("en-US")}</output>
                            </label>
                            <input
                                className="scalable-playground-page__count"
                                id="scale-count"
                                type="range"
                                min="0"
                                max="5000"
                                step="50"
                                value={interactions}
                                onInput={event => setInteractions(Number(event.currentTarget.value))}
                                onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
                                onPointerUp={commitInteractions}
                                onPointerCancel={cancelInteractions}
                                onKeyDown={event => {
                                    if (event.key === "Escape") cancelInteractions();
                                }}
                                onKeyUp={event => {
                                    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) {
                                        commitInteractions(event);
                                    }
                                }}
                                onBlur={commitInteractions}
                            />
                            <div className="scalable-playground-page__range-labels"><span>0</span><span>5,000</span></div>
                        </div>
                        <ViewSettings />
                        <WindowSettings />
                        <ViewSettings temporal />
                    </div>
                </aside>
                <section className="case-study-visualization" aria-label="Widget playground">
                    <h2>Super Provenance Widgets</h2>
                    <div className="case-study-visualization__canvas" aria-busy={loading}>
                        {loading && <div role="status">Loading…</div>}
                        {widgets}
                    </div>
                </section>
            </div>
        </section>
    );
}

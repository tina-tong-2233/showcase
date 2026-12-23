import { useRef } from "react";
import { clippingTriggerForMode, updateBinning, zoomUsesThreshold } from "./scalablePlaygroundScalability";

function Field({ label, children }) {
    return <label className="scalable-playground-page__field"><span className="scalable-playground-page__field-label">{label}</span>{children}</label>;
}

function NumberField({ label, value, onChange, min = 1, max, step = 1 }) {
    return <Field label={label}><input type="number" value={Number.isFinite(value) ? value : ""} onChange={event => onChange(event.target.valueAsNumber)} min={min} max={max} step={step} /></Field>;
}

function TriggerFields({ value, onChange, automatic = false }) {
    return <div className="scalable-playground-page__parameter-branch">
        <Field label="Trigger"><select value={value.type} onChange={event => onChange({ ...value, type: event.target.value })}>
            <option value="interaction">Interaction count</option><option value="time">Elapsed time</option>
        </select></Field>
        {automatic && <Field label="Threshold"><select value={value.automatic ? "auto" : "manual"} onChange={event => onChange({ ...value, automatic: event.target.value === "auto" })}>
            <option value="auto">Auto · based on widget width</option><option value="manual">Custom threshold</option>
        </select></Field>}
        {(!automatic || !value.automatic) && <NumberField label={value.type === "time" ? "Threshold · seconds" : "Threshold · interactions"} value={value[value.type]} onChange={number => onChange({ ...value, [value.type]: number })} />}
    </div>;
}

function SmoothingFields({ value, onChange, temporal }) {
    const options = value[value.method];
    const number = (key, label, constraints = {}) => <NumberField key={key} label={label} value={options[key]} onChange={number => onChange({ ...value, [value.method]: { ...options, [key]: number } })} {...constraints} />;
    const Group = temporal ? "fieldset" : "div";
    return <Group className="scalable-playground-page__parameter-branch">
        {temporal && <legend>Widgets</legend>}
        <Field label="Smoothing method"><select value={value.method} onChange={event => onChange({ ...value, method: event.target.value })}>
            <option value="savgol">Savitzky–Golay</option><option value="gaussian">Gaussian</option><option value="bspline">B-spline</option>
        </select></Field>
        <div className="scalable-playground-page__field-pair">
            {value.method === "savgol" && <>{number("window_size", "Window size (points)", { min: 3, step: 2 })}{number("degree", "Coefficient count", { max: options.window_size - 1 })}</>}
            {value.method === "gaussian" && <>{number("sigma", "Smoothing width", { min: 0.1, step: 0.1 })}{number("truncate", "Radius multiplier", { min: 0.1, step: 0.1 })}</>}
            {value.method === "bspline" && <>{number("degree", "Curve degree", { max: 5 })}{number("smoothing_factor", "Smoothing strength", { min: 0, max: 1, step: 0.1 })}{number("knot_spacing", "Curve segment spacing", { min: 0.1, step: 0.1 })}</>}
        </div>
        <TriggerFields value={value.trigger} onChange={trigger => onChange({ ...value, trigger })} />
        {temporal && <NumberField label="Track blur · %" value={value.blur_radius} min={0} step={0.1} onChange={blur_radius => onChange({ ...value, blur_radius })} />}
    </Group>;
}

function TextSmoothingFields({ value, onChange }) {
    return <fieldset className="scalable-playground-page__parameter-branch">
        <legend>Input Text</legend>
        <label className="scalable-playground-page__check-row"><input type="checkbox" checked={value.auto} onChange={event => onChange({ ...value, auto: event.target.checked })} /> Auto</label>
        <Field label="Chart">
            <select disabled={value.auto} value={value.auto ? "auto" : value.mode} onChange={event => onChange({ ...value, mode: event.target.value })}>
                {value.auto && <option value="auto">Based on visible width</option>}
                <option value="scatter">Scatter</option><option value="bar">Bar</option><option value="heatmap">Heatmap</option>
            </select>
        </Field>
        <label className="scalable-playground-page__check-row"><input type="checkbox" checked={value.zoom} onChange={event => onChange({ ...value, zoom: event.target.checked })} /> Zoom In</label>
    </fieldset>;
}

function ZoomFields({ value, onChange }) {
    return <div className="scalable-playground-page__parameter-branch">
        <label className="scalable-playground-page__check-row">
            <input type="checkbox" checked={value.cross_filtering} onChange={event => onChange({ ...value, cross_filtering: event.target.checked })} />
            Enable cross filtering
        </label>
        <fieldset className="scalable-playground-page__checkboxes"><legend>Zoom dimensions</legend>
            {[["interactions", "Interactions"], ["values", "Values"], ["interactions-values", "Interactions + values"]].map(([mode, label]) => <label key={mode}>
                <input type="checkbox" checked={value.modes.includes(mode)} onChange={event => onChange({ ...value, modes: event.target.checked ? [...value.modes, mode] : value.modes.filter(item => item !== mode) })} /> {label}
            </label>)}
        </fieldset>
        <Field label="Tool visibility"><select value={value.visibility} onChange={event => onChange({ ...value, visibility: event.target.value })}>
            <option value="always-shown">Always shown</option>
            <option value="after-threshold">After threshold</option>
            <option value="off">Off</option>
        </select></Field>
        {value.visibility !== "off" && <label className="scalable-playground-page__check-row"><input type="checkbox" checked={value.auto_zoom} onChange={event => onChange({ ...value, auto_zoom: event.target.checked })} /> Automatically zoom on trigger</label>}
        {zoomUsesThreshold(value) && <TriggerFields value={value.trigger} onChange={trigger => onChange({ ...value, trigger })} />}
    </div>;
}

function SettingsSection({ title, children, sectionRef }) {
    return <details ref={sectionRef} className="scalable-playground-page__section"><summary>{title}</summary><div className="scalable-playground-page__section-body">{children}</div></details>;
}

function ViewSettings({ value, onChange, mode, autoRows, temporal = false }) {
    const bin = value.binning;
    const changeBin = patch => onChange({ ...value, binning: updateBinning(bin, patch, mode, autoRows) });
    return <SettingsSection title={temporal ? "Temporal View" : "Aggregate View"}>
        <Field label="Strategy"><select value={value.strategy} onChange={event => onChange({ ...value, strategy: event.target.value })}>
            <option value="none">None</option>
            {temporal && <option value="zoom_in">Zoom In</option>}
            <option value="clipping">Clipping</option>
            <option value="smoothing">Smoothing</option>
            <option value="binning">Binning</option>
            {!temporal && <option value="window">Window</option>}
        </select></Field>
        {value.strategy === "clipping" && <TriggerFields
            automatic
            value={clippingTriggerForMode(value.clipping, mode)}
            onChange={({ type, ...clipping }) => onChange({
                ...value,
                clipping: { ...clipping, typeByMode: { ...clipping.typeByMode, [mode]: type } },
            })}
        />}
        {value.strategy === "smoothing" && <SmoothingFields temporal={temporal} value={value.smoothing} onChange={smoothing => onChange({ ...value, smoothing })} />}
        {temporal && value.strategy === "smoothing" && <TextSmoothingFields value={value.text} onChange={text => onChange({ ...value, text })} />}
        {temporal && value.strategy === "binning" && <div className="scalable-playground-page__parameter-branch">
            <label className="scalable-playground-page__check-row">
                <input type="checkbox" checked={bin.auto} onChange={e => changeBin({ auto: e.target.checked })} />
                Auto binning
            </label>
            {!bin.auto && <>
                <NumberField label={mode === "time" ? "Bin width · seconds" : "Bin width · interactions"} min={0} step={mode === "time" ? "any" : 1} value={bin[mode]} onChange={width => changeBin({ [mode]: width })} />
                <NumberField label="Maximum gap · px" min={0} value={bin.gap} onChange={gap => changeBin({ gap })} />
            </>}
        </div>}
        {!temporal && value.strategy === "binning" && <div className="scalable-playground-page__parameter-branch">
            <p>Bin width applies to both sliders. Input Text groups searches by length.</p>
            <NumberField
                label="Bin width"
                min={0}
                step="any"
                value={value.binWidth}
                onChange={binWidth => onChange({ ...value, binWidth })}
            />
        </div>}
        {temporal && value.strategy === "zoom_in" && <ZoomFields value={value.zoom} onChange={zoom => onChange({ ...value, zoom })} />}
    </SettingsSection>;
}

export default function ScalablePlaygroundSettings({ value, onChange, errors, mode, autoRows }) {
    const windowSection = useRef(null);
    const { aggregate } = value;
    const window = aggregate.window;
    const enabled = aggregate.strategy === "window";
    const changeAggregate = next => {
        if (!enabled && next.strategy === "window") {
            windowSection.current.open = true;
            next = { ...next, previousStrategy: aggregate.strategy };
        }
        onChange({ ...value, aggregate: next });
    };
    const changeWindow = patch => changeAggregate({ ...aggregate, window: { ...window, ...patch } });
    return <>
        <ViewSettings mode={mode} value={aggregate} onChange={changeAggregate} />
        <SettingsSection title="Aggregate Window" sectionRef={windowSection}>
            <div className="scalable-playground-page__toggle-row">
                <span>Enable window</span>
                <button className="scalable-playground-page__switch" type="button" role="switch"
                    aria-label="Enable aggregate window" aria-checked={enabled}
                    onClick={() => changeAggregate({ ...aggregate, strategy: enabled ? aggregate.previousStrategy ?? "none" : "window" })}>
                    <span />
                </button>
            </div>
            {enabled && <div className="scalable-playground-page__field-pair scalable-playground-page__parameter-branch">
                <NumberField label="Window size" value={window.window_size} max={100} onChange={window_size => changeWindow({ window_size })} />
                <NumberField label="Window start" value={window.window_start} min={0} max={100 - window.window_size} onChange={window_start => changeWindow({ window_start })} />
            </div>}
        </SettingsSection>
        <ViewSettings temporal mode={mode} autoRows={autoRows} value={value.temporal} onChange={temporal => onChange({ ...value, temporal })} />
        {errors.length > 0 && <div role="alert">{errors.map(error => <div key={error}>{error}</div>)}</div>}
    </>;
}

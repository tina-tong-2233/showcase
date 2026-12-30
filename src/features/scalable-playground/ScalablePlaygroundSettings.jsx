import { cloneElement, useId, useState } from "react";
import { actionStrategies, binAlgorithms, binInteger, canSelectActionStrategy, createCondition, createRule, createScalabilityAction, getZoomActions, setSavgolWindow } from "./scalablePlaygroundScalability";

function Field({ label, info, children }) {
    const id = useId();
    if (info) return <div className="scalable-playground-page__field">
        <div className="scalable-playground-page__field-label scalable-playground-page__field-label--with-info">
            <label htmlFor={id}>{label}</label>
            <button type="button" className="scalable-playground-page__field-info" aria-label="Applied Widget" aria-describedby={`${id}-info`}>i</button>
            <span id={`${id}-info`} className="scalable-playground-page__field-tooltip" role="tooltip">{info}</span>
        </div>
        {cloneElement(children, { id })}
    </div>;
    return <label className="scalable-playground-page__field"><span className="scalable-playground-page__field-label">{label}</span>{children}</label>;
}

function NumberField({ label, value, onChange, min = 1, max, step = 1 }) {
    return <Field label={label}><input type="number" value={Number.isFinite(value) ? value : ""} onChange={event => onChange(event.target.valueAsNumber)} min={min} max={max} step={step} /></Field>;
}

function DecimalField({ label, info, value, onChange }) {
    const [draft, setDraft] = useState(null);
    return <Field label={label} info={info}><input type="text" inputMode="decimal"
        value={draft ?? (Number.isFinite(value) ? String(value) : "")}
        onInput={event => {
            const text = event.currentTarget.value;
            setDraft(text);
            const decimal = text.trim().replace(",", ".");
            const number = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal) ? Number(decimal) : NaN;
            if (!Object.is(number, value)) onChange(number);
        }}
        onBlur={() => { if (Number.isFinite(value)) setDraft(null); }}
    /></Field>;
}

function TriggerFields({ value, onChange, automatic = false, grouped = false }) {
    const fields = <>
        <Field label="Trigger"><select value={value.type} onChange={event => onChange({ ...value, type: event.target.value })}>
            <option value="interaction">Interaction count</option><option value="time">Elapsed time</option>
        </select></Field>
        {automatic && <Field label="Threshold"><select value={value.automatic ? "auto" : "manual"} onChange={event => onChange({ ...value, automatic: event.target.value === "auto" })}>
            <option value="auto">Auto · based on widget width</option><option value="manual">Custom threshold</option>
        </select></Field>}
        {(!automatic || !value.automatic) && <NumberField label={value.type === "time" ? "Threshold · seconds" : "Threshold · interactions"} value={value[value.type]} onChange={number => onChange({ ...value, [value.type]: number })} />}
    </>;
    return grouped ? fields : <div className="scalable-playground-page__parameter-branch">{fields}</div>;
}

function SmoothingMethodFields({ value, onChange, info }) {
    const options = value[value.method];
    const number = (key, label, { decimal = false, ...constraints } = {}) => {
        const Input = decimal ? DecimalField : NumberField;
        return <Input key={key} label={label} value={options[key]} onChange={number => onChange({ ...value, [value.method]: { ...options, [key]: number } })} {...constraints} />;
    };
    return <>
        <Field label={info ? "Method" : "Smoothing method"} info={info}><select value={value.method} onChange={event => onChange({ ...value, method: event.target.value })}>
            <option value="savgol">Savitzky–Golay</option><option value="gaussian">Gaussian</option><option value="bspline">B-spline</option>
        </select></Field>
        <div className="scalable-playground-page__field-pair">
            {value.method === "savgol" && <>
                <NumberField label="Window size" value={options.window_size} min={3} step={2} onChange={windowSize => onChange(setSavgolWindow(value, windowSize))} />
                {number("degree", "Degree", { max: options.window_size - 1 })}
            </>}
            {value.method === "gaussian" && <>{number("sigma", "Sigma", { decimal: true })}{number("truncate", "Truncate", { decimal: true })}</>}
            {value.method === "bspline" && <>{number("degree", "Degree", { max: 5 })}{number("smoothing_factor", "Strength", { decimal: true })}{number("knot_spacing", "Knot spacing", { decimal: true })}</>}
        </div>
    </>;
}

function SmoothingFields({ value, onChange, temporal, composite = false }) {
    const setTrigger = trigger => onChange({ ...value, trigger });
    if (!temporal) return <div className="scalable-playground-page__parameter-branch">
        <SmoothingMethodFields value={value} onChange={onChange} />
        {!composite && <TriggerFields value={value.trigger} onChange={setTrigger} />}
    </div>;

    return <>
        <TriggerFields grouped value={value.trigger} onChange={setTrigger} />
        <SmoothingMethodFields value={value} onChange={onChange}
            info="Applies to Single Slider, Range Slider, Input Text" />
        <DecimalField label="Track blur · %" value={value.blur_radius} onChange={blur_radius => onChange({ ...value, blur_radius })}
            info="Applies to Checkbox Group, Radio Button Group, Single Select Dropdown, Multi Select Dropdown, SuperProvenance" />
    </>;
}

function BinNumber({ label, info, value, onChange, max }) {
    return <Field label={label} info={info}>
        <input type="number" min={1} step={1} max={max}
            value={binInteger(value) ? value : ""}
            onChange={event => {
                const n = event.target.valueAsNumber;
                onChange(binInteger(n) && (!max || n <= max) ? n : NaN);
            }} />
    </Field>;
}

function BinningFields({ value, onChange, temporal, mode }) {
    const manual = !temporal || !value.autoBinning;
    const defined = value.algorithm === "defined_interval";
    return <div className="scalable-playground-page__parameter-branch">
        {/* {!temporal && <p>Applies to Single Slider and Range Slider only.</p>} */}
        {temporal && <label className="scalable-playground-page__check-row">
            <input type="checkbox" checked={value.autoBinning} onChange={event => onChange({ ...value, autoBinning: event.target.checked })} /> Auto binning
        </label>}
        {manual && <>
            <Field label="Algorithm"><select value={value.algorithm} onChange={event => onChange({ ...value, algorithm: event.target.value })}>
                {Object.entries(binAlgorithms).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></Field>
            {defined && <BinNumber label={temporal ? "Defined Bin Interval · " + (mode === "time" ? "seconds" : "interactions") : "Defined Bin Interval"}
                info={temporal && mode === "time" ? "SuperProvenance always measures this interval in interactions, not seconds." : undefined}
                value={value.definedBinInterval} onChange={definedBinInterval => onChange({ ...value, definedBinInterval })} />}
            {!defined && value.algorithm !== "percentile" && <BinNumber label="Bin Count" max={100} value={value.binCount}
                onChange={binCount => onChange({ ...value, binCount })} />}
        </>}
    </div>;
}

function CrossFilteringField({ value, onChange }) {
    return <label className="scalable-playground-page__check-row"><input type="checkbox" checked={value} onChange={event => onChange(event.target.checked)} /> Enable cross filtering</label>;
}

function ZoomFields({ value, onChange, temporal, composite = false }) {
    return <div className="scalable-playground-page__parameter-branch">
        {temporal && !composite && <CrossFilteringField value={value.cross_filtering} onChange={cross_filtering => onChange({ ...value, cross_filtering })} />}
        <fieldset className="scalable-playground-page__checkboxes"><legend>Zoom dimensions</legend>
            {[["interactions", "Interactions"], ["values", "Values"], ["interactions-values", "Interactions + values"]].map(([mode, label]) => <label key={mode}>
                <input type="checkbox" checked={value.modes.includes(mode)} onChange={event => onChange({ ...value, modes: event.target.checked ? [...value.modes, mode] : value.modes.filter(item => item !== mode) })} /> {label}
            </label>)}
        </fieldset>
        <Field label="Tool visibility"><select value={value.visibility} onChange={event => onChange({ ...value, visibility: event.target.value })}>
            <option value="all-active">Always visible</option>{!composite && <option value="after-trigger">After trigger</option>}<option value="off">Off</option>
        </select></Field>
        {value.visibility !== "off" && <label className="scalable-playground-page__check-row"><input type="checkbox" checked={value.auto_zoom} onChange={event => onChange({ ...value, auto_zoom: event.target.checked })} /> Automatically zoom on trigger</label>}
        {value.visibility !== "off" && ((!composite && value.visibility === "after-trigger") || value.auto_zoom) && <TriggerFields value={value.trigger} onChange={trigger => onChange({ ...value, trigger })} />}
    </div>;
}

function SettingsSection({ title, strategy, children }) {
    return <details className="scalable-playground-page__section"><summary>{title} · {strategyLabels[strategy]}</summary><div className="scalable-playground-page__section-body">{children}</div></details>;
}

const strategyLabels = { none: "None", binning: "Binning", composite: "Composite", clipping: "Clipping", smoothing: "Smoothing", zoom_in: "Zoom In", window: "Window" };

function StrategyFields({ value, onChange, temporal, mode, composite = false }) {
    const window = value.window;
    return <>
        {!temporal && value.strategy === "window" && <div className="scalable-playground-page__field-pair scalable-playground-page__parameter-branch">
            <NumberField label="Window size" value={window.window_size} max={100} onChange={window_size => onChange({ ...value, window: { ...window, window_size } })} />
            <NumberField label="Window start" value={window.window_start} min={0} max={100 - window.window_size} onChange={window_start => onChange({ ...value, window: { ...window, window_start } })} />
        </div>}
        {value.strategy === "clipping" && <TriggerFields automatic value={value.clipping} onChange={clipping => onChange({ ...value, clipping })} />}
        {value.strategy === "binning" && <BinningFields value={value} onChange={onChange} temporal={temporal} mode={mode} />}
        {value.strategy === "smoothing" && <SmoothingFields temporal={temporal} composite={composite} value={value.smoothing} onChange={smoothing => onChange({ ...value, smoothing })} />}
        {value.strategy === "zoom_in" && <ZoomFields temporal={temporal} composite={composite} value={value.zoom} onChange={zoom => onChange({ ...value, zoom })} />}
    </>;
}

function EditorSection({ title, children, actions }) {
    return <fieldset className="scalable-playground-page__editor-section">
        <legend>{title}</legend>
        {actions && <div className="scalable-playground-page__editor-actions">{actions}</div>}
        {children}
    </fieldset>;
}

function ConditionEditor({ value, onChange }) {
    const updateChild = child => onChange({ ...value, children: value.children.map(item => item.id === child.id ? child : item) });
    return <div className="scalable-playground-page__condition">
        <Field label="Condition type"><select value={value.type} onChange={event => {
            const type = event.target.value;
            onChange({ ...value, type, children: type !== "comparison" && value.type === "comparison" && !value.children.length ? [createCondition()] : value.children });
        }}>
            <option value="comparison">Comparison</option><option value="all">All (AND)</option><option value="any">Any (OR)</option>
        </select></Field>
        {value.type === "comparison" ? <>
            <Field label="Metric"><select value={value.metric} onChange={event => onChange({ ...value, metric: event.target.value })}>
                <option value="interactions">Interaction count</option><option value="time">Elapsed time · seconds</option>
            </select></Field>
            <div className="scalable-playground-page__field-pair">
                <Field label="Comparison"><select value={value.operator} onChange={event => onChange({ ...value, operator: event.target.value })}>
                    <option value="lt">&lt;</option><option value="lte">≤</option><option value="gt">&gt;</option><option value="gte">≥</option><option value="eq">=</option>
                </select></Field>
                <NumberField label="Value" value={value.value} min={0} step="any" onChange={number => onChange({ ...value, value: number })} />
            </div>
        </> : <>
            {value.children.map((child, index) => <EditorSection key={child.id} title={`Condition ${index + 1}`} actions={
                <button type="button" aria-label={`Delete condition ${index + 1}`} onClick={() => onChange({ ...value, children: value.children.filter(item => item.id !== child.id) })}>Delete</button>
            }>
                <ConditionEditor value={child} onChange={updateChild} />
            </EditorSection>)}
            <button type="button" onClick={() => onChange({ ...value, children: [...value.children, createCondition()] })}>Add condition</button>
        </>}
    </div>;
}

function ActionList({ title, value, onChange, temporal, mode }) {
    const strategies = actionStrategies(temporal);
    const nextStrategy = strategies.find(strategy => canSelectActionStrategy(strategy, value));
    return <EditorSection title={title}>
        {value.map((action, index) => <EditorSection key={action.id} title={`Action ${index + 1}`} actions={
            <button type="button" aria-label={`Delete action ${index + 1}`} onClick={() => onChange(value.filter(item => item.id !== action.id))}>Delete</button>
        }>
            <Field label="Strategy"><select value={action.strategy} onChange={event => onChange(value.map(item => item.id === action.id ? { ...item, strategy: event.target.value } : item))}>
                {strategies.map(strategy => <option key={strategy} value={strategy} disabled={!canSelectActionStrategy(strategy, value, action.id)}>{strategyLabels[strategy]}</option>)}
            </select></Field>
            <StrategyFields composite temporal={temporal} mode={mode} value={action} onChange={next => onChange(value.map(item => item.id === next.id ? next : item))} />
        </EditorSection>)}
        <button type="button" disabled={!nextStrategy} onClick={() => onChange([...value, createScalabilityAction(nextStrategy)])}>Add action</button>
    </EditorSection>;
}

function CompositeFields({ value, onChange, temporal, mode }) {
    const updateRule = rule => onChange({ ...value, rules: value.rules.map(item => item.id === rule.id ? rule : item) });
    const moveRule = (index, direction) => {
        const rules = [...value.rules];
        const [rule] = rules.splice(index, 1);
        rules.splice(index + direction, 0, rule);
        onChange({ ...value, rules });
    };
    return <div className="scalable-playground-page__parameter-branch">
        <EditorSection title="Rules">
            {value.rules.map((rule, index) => <EditorSection key={rule.id} title={`Rule ${index + 1}`} actions={<>
                <button type="button" aria-label={`Move rule ${index + 1} up`} disabled={index === 0} onClick={() => moveRule(index, -1)}>Up</button>
                <button type="button" aria-label={`Move rule ${index + 1} down`} disabled={index === value.rules.length - 1} onClick={() => moveRule(index, 1)}>Down</button>
                <button type="button" aria-label={`Delete rule ${index + 1}`} onClick={() => onChange({ ...value, rules: value.rules.filter(item => item.id !== rule.id) })}>Delete</button>
            </>}>
                <EditorSection title="When"><ConditionEditor value={rule.when} onChange={when => updateRule({ ...rule, when })} /></EditorSection>
                <ActionList title="Apply" temporal={temporal} mode={mode} value={rule.apply} onChange={apply => updateRule({ ...rule, apply })} />
            </EditorSection>)}
            <button type="button" onClick={() => onChange({ ...value, rules: [...value.rules, createRule()] })}>Add rule</button>
        </EditorSection>
        <ActionList title="Default" temporal={temporal} mode={mode} value={value.default} onChange={actions => onChange({ ...value, default: actions })} />
    </div>;
}

function ViewSettings({ value, onChange, mode, temporal = false }) {
    return <SettingsSection strategy={value.strategy} title={temporal ? "Temporal View" : "Aggregate View"}>
        <Field label="Strategy"><select value={value.strategy} onChange={event => onChange({ ...value, strategy: event.target.value })}>
            <option value="none">None</option>{temporal && <option value="zoom_in">Zoom In</option>}<option value="clipping">Clipping</option><option value="smoothing">Smoothing</option>
            <option value="binning">Binning</option>{!temporal && <option value="window">Window</option>}<option value="composite">Composite</option>
        </select></Field>
        {value.strategy === "composite" ? <>
            {temporal && getZoomActions(value).length > 0 && <CrossFilteringField value={value.zoom.cross_filtering} onChange={cross_filtering => onChange({ ...value, zoom: { ...value.zoom, cross_filtering } })} />}
            <CompositeFields temporal={temporal} mode={mode} value={value.composite} onChange={composite => onChange({ ...value, composite })} />
        </> : <StrategyFields temporal={temporal} mode={mode} value={value} onChange={onChange} />}
    </SettingsSection>;
}

export default function ScalablePlaygroundSettings({ value, onChange, errors, mode }) {
    return <>
        <ViewSettings value={value.aggregate} onChange={aggregate => onChange({ ...value, aggregate })} />
        <ViewSettings temporal mode={mode} value={value.temporal} onChange={temporal => onChange({ ...value, temporal })} />
        {errors.length > 0 && <div role="alert">{errors.map(error => <div key={error}>{error}</div>)}</div>}
    </>;
}

"use client";
import { DAMAGE_TYPES, type DamageMark, type DamageType, damageZone, MAX_DAMAGE_MARKS, SKETCH, SKETCH_LABELS, SKETCH_VIEWS, sketchShapes } from "@kos/core";
import { type MouseEvent, useState } from "react";

/** Die Zeichnung mit den nummerierten Schäden. Mit onAdd lässt sich ein Punkt durch Tippen setzen. */
export function SketchSvg({ marks, selected, onAdd, onSelect, className }: {
  marks: DamageMark[];
  selected?: number | null;
  onAdd?: (x: number, y: number) => void;
  onSelect?: (i: number) => void;
  className?: string;
}) {
  const click = (ev: MouseEvent<SVGSVGElement>) => {
    if (!onAdd) return;
    const svg = ev.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    if (damageZone(p.x, p.y)) onAdd(p.x, p.y);
  };
  return (
    <svg viewBox={`0 0 ${SKETCH.width} ${SKETCH.height}`} className={className} onClick={click} role={onAdd ? "img" : undefined}
      aria-label={onAdd ? "Fahrzeugskizze: auf die Stelle eines Schadens tippen" : "Fahrzeugskizze mit Schäden"}
      style={onAdd ? { cursor: "crosshair", touchAction: "manipulation" } : undefined}>
      {SKETCH_LABELS.map((l) => (
        <text key={l.text} x={l.x} y={l.y} textAnchor={l.anchor} fontSize={8} fill="#737373">{l.text}</text>
      ))}
      {SKETCH_VIEWS.map((v) => {
        const s = sketchShapes(v.key);
        return (
          <g key={v.key} transform={`translate(${v.dx} ${v.dy})`} fill="none" stroke="#525252" strokeWidth={1} strokeLinejoin="round">
            <path d={s.body} fill="#fafafa" strokeWidth={1.3} />
            {s.details.map((d) => <path key={d} d={d} />)}
          </g>
        );
      })}
      {marks.map((m, i) => (
        <g key={i} onClick={onSelect ? (ev) => { ev.stopPropagation(); onSelect(i); } : undefined} style={onSelect ? { cursor: "pointer" } : undefined}>
          {selected === i && <circle cx={m.x} cy={m.y} r={11} fill="none" stroke="#1d1d1f" strokeWidth={2} />}
          <circle cx={m.x} cy={m.y} r={7.5} fill={m.before ? "#d97706" : "#dc2626"} stroke="#fff" strokeWidth={1.2} />
          <text x={m.x} y={m.y + 3.2} textAnchor="middle" fontSize={9} fontWeight={700} fill="#fff">{i + 1}</text>
        </g>
      ))}
    </svg>
  );
}

/** Liste der Markierungen, z. B. auf der Ansicht eines abgeschlossenen Protokolls */
export function DamageList({ marks }: { marks: DamageMark[] }) {
  return (
    <ol className="space-y-1 text-sm">
      {marks.map((m, i) => (
        <li key={i} className="flex gap-2">
          <Badge n={i + 1} before={m.before} />
          <span>
            {m.type}{damageZone(m.x, m.y) && <span className="text-muted">, {damageZone(m.x, m.y)}</span>}
            {m.note && <>: {m.note}</>}
            {m.before && <span className="text-amber-700"> (schon bei der Abholung)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Badge({ n, before }: { n: number; before?: boolean }) {
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${before ? "bg-amber-600" : "bg-red-600"}`}>{n}</span>
  );
}

/** Skizze zum Ausfüllen: Tippen setzt einen Punkt, darunter Art und Notiz je Punkt. Schreibt JSON in ein verstecktes Feld. */
export function DamageSketchEditor({ name, initial, onChange }: { name: string; initial: DamageMark[]; onChange?: (marks: DamageMark[]) => void }) {
  const [marks, setMarks] = useState(initial);
  const [selected, setSelected] = useState<number | null>(null);
  const update = (next: DamageMark[]) => {
    setMarks(next);
    onChange?.(next);
  };
  const add = (x: number, y: number) => {
    if (marks.length >= MAX_DAMAGE_MARKS) return;
    update([...marks, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, type: "Kratzer" }]);
    setSelected(marks.length);
  };
  const patch = (i: number, p: Partial<DamageMark>) => update(marks.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const remove = (i: number) => {
    update(marks.filter((_, j) => j !== i));
    setSelected(null);
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={JSON.stringify(marks)} />
      <p className="text-xs text-muted">Auf die Stelle tippen, an der ein Schaden ist. Danach Art und kurze Notiz angeben, am besten mit Fotonummer.</p>
      <SketchSvg marks={marks} selected={selected} onAdd={add} onSelect={setSelected}
        className="w-full max-w-md select-none rounded-lg border border-neutral-200 bg-white" />
      {marks.length > 0 && (
        <ol className="space-y-2">
          {marks.map((m, i) => (
            <li key={i} className={`rounded-md p-2 ${selected === i ? "bg-accent-soft" : "bg-neutral-50"}`} onFocus={() => setSelected(i)}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge n={i + 1} before={m.before} />
                <select aria-label={`Art von Schaden ${i + 1}`} value={m.type} onChange={(e) => patch(i, { type: e.target.value as DamageType })}
                  className="rounded-md border border-neutral-300 bg-surface px-2 py-1.5 text-sm">
                  {DAMAGE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input aria-label={`Notiz zu Schaden ${i + 1}`} value={m.note ?? ""} maxLength={120} placeholder="z. B. 10 cm, Foto 4"
                  onChange={(e) => patch(i, { note: e.target.value })}
                  className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-surface px-2 py-1.5 text-sm" />
                <button type="button" onClick={() => remove(i)} className="rounded-md px-2 py-1.5 text-sm text-red-600 hover:bg-red-50"
                  aria-label={`Schaden ${i + 1} entfernen`}>Entfernen</button>
              </div>
              <p className="mt-1 pl-8 text-xs text-muted">
                {damageZone(m.x, m.y)}{m.before && <span className="text-amber-700"> · schon bei der Abholung</span>}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AlertCircle, Check, Copy, FileText, History, Lock, RotateCcw, X} from 'lucide-react';
import {patchNativeOrg} from '../lib/native-org.mjs';
import {compareSnapshots, highlight, previewSnapshot} from '../lib/recovery-diff.mjs';
import './recovery.css';

function dateLabel(time) {
  const date = new Date(time);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, {dateStyle:'medium', timeStyle:'medium'}) : '';
}

function prepareDraft(draft) {
  if (!draft || draft.raw || !draft.baseDocument || typeof draft.source !== 'string') return draft;
  try {
    return {...draft, source:patchNativeOrg(draft.source, draft.baseDocument, draft.document, {id:draft.id}), raw:true};
  } catch {
    // Never present the unedited base source as the user's recovered work.
    return {...draft, source:undefined, raw:false, copyOnly:true};
  }
}

function Difference({text, other}) {
  if (text === null) return <em>Absent</em>;
  if (!text) return <em>Empty</em>;
  const [before, change, after] = highlight(text, other || '');
  return <>{before}{change && <mark>{change.replace(/\r/g, '␍')}</mark>}{after}</>;
}

function Comparison({disk, draft, emacs, past, busy, setBusy, onApply, onCopy, onDisk, onClose}) {
  const sources = useMemo(() => [
    disk && {name:'On disk', data:disk},
    draft && {name:'Borg draft', data:prepareDraft(draft)},
    emacs && {name:'Emacs autosave', data:emacs},
    past && {name:'Earlier version', data:past}
  ].filter(Boolean), [disk, draft, emacs, past]);
  const copyOnly = sources.some(item => item.data.copyOnly);
  const {changes, merge} = useMemo(() => compareSnapshots(sources.map(item => item.data)), [sources]);
  const initial = past ? sources.length - 1 : disk && sources.length > 1 ? 1 : 0;
  const [choices, choose] = useState(() => changes.map(() => initial));
  const [preview, setPreview] = useState(false), [limit, setLimit] = useState(60);
  const [confirm, setConfirm] = useState(null), [error, setError] = useState('');
  const pending = useRef(false);
  const full = preview || !changes.length;
  const selected = sources.findIndex((_, side) => choices.every(value => value === side));
  const unchanged = disk && selected === 0;
  const readOnly = !disk || disk.lock || disk.emacsRecovery || disk.document?.archived || copyOnly;
  const result = () => {
    const snapshot = merge(choices);
    return copyOnly ? {...snapshot, source:undefined, raw:false} : snapshot;
  };
  async function run(action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (action === 'disk') await onDisk();
      else if (action === 'copy') {
        const draftIndex = disk ? 1 : 0;
        const keptDraft = !!draft && choices.every(side => side === draftIndex);
        await onCopy(result(), {keptDraft});
      }
      else await onApply(result());
    } catch (e) {
      setError(e.message);
    } finally {
      pending.current = false;
      setBusy(false);
      setConfirm(null);
    }
  }
  return <>
    <div className="recovery-notes">
      {!disk && <p><AlertCircle size={15}/>The saved file is unavailable. You can still save a separate copy.</p>}
      {disk?.lock && <p><Lock size={15}/>Emacs has locked this file. Save a copy or close it in Emacs and reopen it here.</p>}
      {disk?.emacsRecovery && <p><AlertCircle size={15}/>A newer Emacs autosave exists. Resolve it in Emacs before replacing this file.</p>}
      {disk?.document?.archived && <p><Lock size={15}/>This file is archived. You can save a separate copy.</p>}
      {copyOnly && <p><AlertCircle size={15}/>These edits cannot be written safely to Org. Save the visual document as a Borg copy.</p>}
      {draft && <p>Borg keeps unsaved drafts in this browser profile. Clearing site data removes them.</p>}
      {emacs && <p>Emacs autosave files are left untouched.</p>}
    </div>
    <fieldset className="recovery-comparison" disabled={busy || !!confirm} style={{'--versions':sources.length}}>
      {changes.length > 0 && <>
        <div className="recovery-summary">
          <strong>{changes.length} {changes.length === 1 ? 'difference' : 'differences'}</strong>
          <span>{selected === -1 ? 'Mixed selection' : sources[selected].name + ' selected'}</span>
          <button aria-pressed={preview} onClick={() => setPreview(!preview)}><FileText size={14}/>{preview ? 'Compare changes' : 'Preview result'}</button>
        </div>
        <div className="recovery-columns recovery-sources">
          {sources.map(({name, data}, side) => <button key={name} aria-pressed={selected === side}
            aria-label={'Use all from ' + name} onClick={() => choose(changes.map(() => side))}>
            <span><strong>{name}</strong><small>{dateLabel(data.time)}</small></span>
            {selected === side ? <Check aria-hidden="true" size={17}/> : <span className="recovery-use-all">Use all</span>}
          </button>)}
        </div>
      </>}
      {full ? <div className="recovery-scroll" tabIndex={0} aria-label="Result preview">
        {sources.length > 1 && !changes.length && <p className="recovery-identical">The versions match.</p>}
        <pre>{previewSnapshot(result()) || 'Empty document'}</pre>
      </div> : <div className="recovery-scroll" aria-label="Differences">
        <p className="recovery-hint">Select the text to keep in each row.</p>
        {changes.slice(0, limit).map(({label, values}, index) => <div className="recovery-change" key={index}>
          <div className="recovery-label">{label}</div>
          <div className="recovery-columns" role="group" aria-label={label}>
            {values.map((text, side) => {
              const other = side ? values[0] : values.find(value => value !== text);
              return <button key={side} aria-pressed={choices[index] === side}
                aria-label={'Use ' + sources[side].name + ' for ' + label}
                onClick={() => choose(old => old.map((value, at) => at === index ? side : value))}>
                <span className="recovery-side">{sources[side].name}</span>
                <span className="recovery-value"><Difference text={text} other={other}/></span>
                {choices[index] === side && <Check size={15} aria-hidden="true"/>}
              </button>;
            })}
          </div>
        </div>)}
        {limit < changes.length && <button className="recovery-more" onClick={() => setLimit(limit + 60)}>Show more differences ({changes.length - limit} remaining)</button>}
      </div>}
    </fieldset>
    {error && <p className="dialog-error" role="alert">{error}</p>}
    {confirm ? <div className="recovery-confirm">
      <p role="alert">{confirm === 'disk' ? 'Discard the unsaved Borg draft? This cannot be undone.' : 'Replace the saved file with the selected changes?'}</p>
      <div className="dialog-actions">
        <button autoFocus disabled={busy} onClick={() => setConfirm(null)}>Go back</button>
        <button className="primary" disabled={busy} onClick={() => run(confirm)}>{confirm === 'disk' ? 'Discard draft' : 'Replace saved file'}</button>
      </div>
    </div> : <div className="dialog-actions recovery-actions">
      <button disabled={busy} onClick={onClose}>Cancel</button>
      {!past && onDisk && <button disabled={busy} onClick={() => draft ? setConfirm('disk') : run('disk')}>{disk ? 'Keep disk version' : 'Discard draft'}</button>}
      {onCopy && <button disabled={busy} className={readOnly ? 'primary' : 'recovery-copy'} onClick={() => run('copy')}><Copy size={15}/>Save a copy</button>}
      {!readOnly && <button className="primary" disabled={busy || unchanged} onClick={() => setConfirm('apply')}><RotateCcw size={15}/>Restore and save</button>}
    </div>}
  </>;
}

export function RecoveryDialog({versions, loadVersion, ...props}) {
  const {disk, draft, emacs, onClose} = props;
  const dialog = useRef(), loader = useRef(loadVersion);
  loader.current = loadVersion;
  const [key, select] = useState(versions?.[0]?.key), [loaded, setLoaded] = useState(null);
  const [busy, setBusy] = useState(false), [attempt, retry] = useState(0);
  const version = versions?.find(item => item.key === key);
  const current = loaded?.key === key ? loaded : null;
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (!version) return;
    let active = true;
    setLoaded(null);
    async function read() {
      try {
        const snapshot = await loader.current(key);
        if (active) setLoaded({key, past:{...snapshot, time:version.time}});
      } catch (error) {
        if (active) setLoaded({key, error:error.message});
      }
    }
    read();
    return () => { active = false; };
  }, [key, attempt]);
  return <dialog ref={dialog} className="modal recovery-dialog" role="dialog" aria-modal="true"
    aria-labelledby="recovery-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <button className="modal-close" aria-label="Close comparison" disabled={busy} onClick={onClose}><X size={20}/></button>
    <header>
      <div className="eyebrow"><History size={14}/>{versions ? 'Saved versions' : 'Recovery'}</div>
      <h2 id="recovery-title">{versions ? 'Version history' : 'Review changes'}</h2>
      <div className="recovery-file">{(disk || draft || emacs)?.id}</div>
    </header>
    {version && <label className="recovery-picker">Compare with
      <select disabled={busy} value={key} onChange={event => select(event.target.value)}>
        {versions.map(({key, time, kind}, index) => <option key={key} value={key}>{dateLabel(time)} · {kind || 'Version'} · #{versions.length - index}</option>)}
      </select>
    </label>}
    {versions && !version ? <p className="recovery-blank">No earlier versions are available for this file.</p>
      : current?.error ? <p className="dialog-error" role="alert">{current.error} <button onClick={() => retry(attempt + 1)}>Try again</button></p>
      : versions && !current ? <p className="recovery-blank" role="status">Loading version…</p>
      : <Comparison key={key} {...props} past={current?.past} busy={busy} setBusy={setBusy}/>}
  </dialog>;
}

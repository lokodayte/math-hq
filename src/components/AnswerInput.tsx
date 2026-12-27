import { useRef, useState } from 'react';
import { MAX_ANSWER_LENGTH } from '../domain/checker.ts';
import { t } from '../i18n/index.ts';
import { MathText } from './MathText.tsx';

/** `text` is inserted; `back` moves the cursor back inside the inserted brackets. */
const KEYS: { label: string; text: string; back?: number; name: 'kSquare' | 'kCube' | 'kRoot' | 'kFraction' | 'kPi' | 'kPlusMinus' | 'kMinus' | 'kComma' | 'kX' | 'kLess' | 'kGreater' | 'kLessEq' | 'kGreaterEq' | 'kBrackets' | 'kPower' | 'kInfinity' | 'kDegree' }[] = [
  { label: '/', text: '/', name: 'kFraction' }, { label: ',', text: ',', name: 'kComma' }, { label: '−', text: '−', name: 'kMinus' }, { label: '√', text: '√()', back: 1, name: 'kRoot' }, { label: 'x²', text: '²', name: 'kSquare' },
  { label: 'xⁿ', text: '^', name: 'kPower' }, { label: 'x', text: 'x', name: 'kX' }, { label: 'π', text: 'π', name: 'kPi' }, { label: '( )', text: '()', back: 1, name: 'kBrackets' }, { label: '±', text: '±', name: 'kPlusMinus' },
  { label: '<', text: '<', name: 'kLess' }, { label: '>', text: '>', name: 'kGreater' }, { label: '≤', text: '≤', name: 'kLessEq' }, { label: '≥', text: '≥', name: 'kGreaterEq' }, { label: '°', text: '°', name: 'kDegree' }, { label: '∞', text: '∞', name: 'kInfinity' },
];
export function AnswerInput({ value, onChange, onSubmit, disabled, describedBy, invalid }: { value: string; onChange: (v: string) => void; onSubmit: () => void; disabled?: boolean; describedBy?: string; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [keys, setKeys] = useState(true);
  const insert = (text: string, back = 0) => {
    const el = ref.current;
    if (!el) return;
    const from = el.selectionStart ?? value.length, to = el.selectionEnd ?? from;
    const inner = value.slice(from, to), put = back ? text.slice(0, -1) + inner + text.slice(-1) : text;
    onChange((value.slice(0, from) + put + value.slice(to)).slice(0, MAX_ANSWER_LENGTH));
    const at = from + put.length - (back && !inner ? back : 0);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at, at); });
  };
  return <div className="answer">
    <label className="answer-label" htmlFor="answer-field">{t('yourAnswer')}</label>
    <div className="answer-row">
      <input id="answer-field" ref={ref} className="answer-field" value={value} disabled={disabled} maxLength={MAX_ANSWER_LENGTH} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-describedby={describedBy} aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onSubmit(); } }} />
      <button type="button" className="keys-toggle" aria-expanded={keys} aria-controls="math-keys" aria-label={t('mathKeys')} onClick={() => setKeys(!keys)}>√ x²</button>
    </div>
    {/[/√^²³]/.test(value) && <div className="answer-preview" aria-hidden="true"><MathText>{value}</MathText></div>}
    {keys && !disabled && <div className="math-keys" id="math-keys" role="group" aria-label={t('mathKeys')}>{KEYS.map((k) => <button key={k.name} type="button" aria-label={t(k.name)} title={t(k.name)} onClick={() => insert(k.text, k.back)}>{k.label}</button>)}</div>}
  </div>;
}

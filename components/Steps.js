'use client';
import { useApp } from './AppProvider';
// 1 = details, 2 = payment, 3 = confirmed. Purely visual; it shows the guest where they are.
export default function Steps({ current }) {
  const { t } = useApp();
  const items = [t('step_details'), t('step_payment'), t('step_done')];
  return (
    <ol className="steps" aria-label="Progress">
      {items.map((l, i) => (
        <li key={l} className={i + 1 < current ? 'done' : i + 1 === current ? 'now' : ''} aria-current={i + 1 === current ? 'step' : undefined}>
          <span className="dot">{i + 1 < current ? '✓' : i + 1}</span><span className="lbl">{l}</span>
        </li>
      ))}
    </ol>
  );
}

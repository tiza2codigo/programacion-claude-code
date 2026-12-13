/** Piezas pequeñas que comparten las pantallas de la web. */
import { tagLabel, type Tag } from '@recetario/client';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n.tsx';

/** Tiempos máximos que se pueden elegir en el catálogo y en el plan. */
export const MAX_MINUTES_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

export function TagList({ tags }: { tags: readonly Tag[] }) {
  const { language } = useI18n();
  if (tags.length === 0) return null;
  return (
    <ul className="tags">
      {tags.map((tag) => (
        <li key={tag}>{tagLabel(language, tag)}</li>
      ))}
    </ul>
  );
}

/** Aviso que se lee en voz alta al aparecer. */
export function Notice({ children, tone = 'status' }: { children: ReactNode; tone?: 'status' | 'alert' }) {
  return (
    <p role={tone} className={`notice notice-${tone}`}>
      {children}
    </p>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <p aria-busy="true">{t('common.loading')}</p>;
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert">
      <p>{t('common.error')}</p>
      <button type="button" onClick={onRetry}>
        {t('common.retry')}
      </button>
    </div>
  );
}

/** Control de raciones con −/+ (CA-02.4, CA-06.7). */
export function ServingsControl({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (servings: number) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={label} className="servings">
      <span>{label}</span>
      <button
        type="button"
        aria-label={t('common.servingsLess')}
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label={t('common.servingsMore')}
        disabled={disabled}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

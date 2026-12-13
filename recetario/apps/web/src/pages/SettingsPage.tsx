import { useI18n } from '../i18n.tsx';

/** Pantalla vacía de T0; su contenido llega con W4. */
export function SettingsPage() {
  const { t } = useI18n();
  return <h1>{t('nav.settings')}</h1>;
}

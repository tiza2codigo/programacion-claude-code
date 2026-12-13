/**
 * Ajustes (M4): dirección del servidor de casa y «Probar conexión» (HU-08), idioma de este
 * dispositivo (HU-13) y alergias de la casa (HU-12, CA-12.5). Las alergias las guarda y aplica la
 * API; la dirección y el idioma se guardan solo en el dispositivo.
 */
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import {
  LANGUAGES,
  checkConnection,
  isAllowedServerUrl,
  normalizeServerUrl,
  useAllergies,
  useIngredients,
  useSaveAllergies,
  type ConnectionStatus,
  type Ingredient,
} from '@recetario/client';
import { useAppSettings } from '../app-state.tsx';
import { IngredientPicker } from '../components/IngredientPicker.tsx';
import {
  Body,
  Button,
  Chip,
  ChipRow,
  Heading,
  LoadError,
  Loading,
  Notice,
  Screen,
  colors,
  styles,
} from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';

export function SettingsScreen() {
  const { t } = useI18n();
  return (
    <Screen>
      <Heading>{t('nav.settings')}</Heading>
      <Heading level={2}>{t('settings.server.title')}</Heading>
      <ServerForm submitLabel={t('settings.server.save')} />
      <Heading level={2}>{t('settings.language')}</Heading>
      <LanguagePicker />
      <Heading level={2}>{t('settings.allergies')}</Heading>
      {/* Ajustes solo se abre con dirección del servidor (CA-08.1), donde viven las alergias. */}
      <AllergiesEditor />
    </Screen>
  );
}

type Problem = 'invalid' | 'notLocal';

/** Campo de la dirección, «Probar conexión» y guardar (CA-08.1–08.3). */
export function ServerForm({
  submitLabel,
  onSaved,
}: {
  submitLabel: string;
  onSaved?: () => void;
}) {
  const { t } = useI18n();
  const { serverUrl, saveServerUrl } = useAppSettings();
  const [text, setText] = useState(serverUrl ?? '');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [status, setStatus] = useState<ConnectionStatus | 'testing' | null>(null);
  const [saved, setSaved] = useState(false);

  const parse = (): string | null => {
    const origin = normalizeServerUrl(text);
    const found: Problem | null = !origin
      ? 'invalid'
      : isAllowedServerUrl(origin)
        ? null
        : 'notLocal';
    setProblem(found);
    return found ? null : origin;
  };

  const test = async () => {
    setSaved(false);
    const origin = parse();
    if (!origin) return;
    setStatus('testing');
    setStatus(await checkConnection(origin));
  };

  const save = async () => {
    const origin = parse();
    if (!origin) return;
    await saveServerUrl(origin);
    setText(origin);
    setSaved(true);
    onSaved?.();
  };

  return (
    <View style={styles.section}>
      <Body muted>{t('settings.server.address')}</Body>
      <TextInput
        accessibilityLabel={t('settings.server.address')}
        accessibilityHint={t('settings.server.hint')}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setSaved(false);
          setStatus(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        inputMode="url"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <Body muted>{t('settings.server.hint')}</Body>
      {problem && (
        <Notice tone="alert">
          {t(problem === 'invalid' ? 'settings.server.invalid' : 'settings.server.notLocal')}
        </Notice>
      )}
      <View style={styles.row}>
        <Button
          variant="secondary"
          label={t('settings.server.test')}
          disabled={status === 'testing'}
          onPress={() => void test()}
        />
        <Button label={submitLabel} onPress={() => void save()} />
      </View>
      {status === 'testing' && <Loading label={t('settings.server.testing')} />}
      {status && status !== 'testing' && <ConnectionNotice status={status} />}
      {saved && <Notice>{t('settings.server.saved')}</Notice>}
    </View>
  );
}

/** Los cuatro resultados de «Probar conexión» (CA-08.2). */
function ConnectionNotice({ status }: { status: ConnectionStatus }) {
  const { t } = useI18n();
  const message = t(`settings.connection.${status}`);
  if (status === 'connected') return <Notice>{message}</Notice>;
  if (status === 'server-unreachable') return <Notice tone="alert">{message}</Notice>;
  // Sin visión, todo funciona salvo la foto (RNF-3).
  return (
    <Notice tone="alert">
      {message}. {t('settings.connection.partial')}
    </Notice>
  );
}

/** Idioma de este dispositivo (CA-13.2, CA-13.4). Cada idioma se nombra en su idioma. */
function LanguagePicker() {
  const { t, language, setLanguage } = useI18n();
  return (
    <ChipRow label={t('settings.language')}>
      {LANGUAGES.map((option) => (
        <Chip
          key={option}
          role="radio"
          label={t(`language.${option}`)}
          selected={language === option}
          onPress={() => setLanguage(option)}
        />
      ))}
    </ChipRow>
  );
}

/** Selector de alergias de la casa (CA-12.5): se guardan en el servidor, para todos. */
function AllergiesEditor() {
  const { t } = useI18n();
  const allergies = useAllergies();
  const ingredients = useIngredients();
  const save = useSaveAllergies();

  if (allergies.isPending || ingredients.isPending) return <Loading />;
  if (allergies.isError || ingredients.isError) {
    return (
      <LoadError
        onRetry={() => {
          void allergies.refetch();
          void ingredients.refetch();
        }}
      />
    );
  }

  const ids = allergies.data.ingredient_ids;
  const names = new Map(ingredients.data.ingredients.map((i) => [i.id, i.name]));
  const add = (ingredient: Ingredient) => {
    if (!ids.includes(ingredient.id)) save.mutate([...ids, ingredient.id]);
  };
  const remove = (id: string) => save.mutate(ids.filter((other) => other !== id));

  return (
    <View style={styles.section}>
      <Body muted>{t('settings.allergies.intro')}</Body>
      {ids.length === 0 ? (
        <Body>{t('settings.allergies.empty')}</Body>
      ) : (
        <View accessibilityLabel={t('settings.allergies')} style={styles.row}>
          {ids.map((id) => {
            const name = names.get(id) ?? id;
            return (
              <Button
                key={id}
                variant="secondary"
                label={`${name}  ×`}
                accessibilityLabel={t('settings.allergies.remove', { name })}
                disabled={save.isPending}
                onPress={() => remove(id)}
              />
            );
          })}
        </View>
      )}
      {save.isError && <Notice tone="alert">{t('common.error')}</Notice>}
      <IngredientPicker label={t('settings.allergies.add')} onPick={add} />
    </View>
  );
}

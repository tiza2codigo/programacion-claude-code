/**
 * Buscador que solo propone ingredientes del catálogo, los que devuelve la API y en su orden
 * (CA-10.2). Lo usan la nevera y las alergias.
 */
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useIngredientSearch, type Ingredient } from '@recetario/client';
import { useI18n } from '../i18n.tsx';
import { Body, Button, LoadError, colors, styles } from './ui.tsx';

export function IngredientPicker({
  label,
  onPick,
}: {
  label: string;
  onPick: (ingredient: Ingredient) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const search = useIngredientSearch(text);
  const typed = text.trim();
  const suggestions = typed ? search.data?.ingredients : undefined;

  return (
    <View style={styles.section}>
      <Body muted>{label}</Body>
      <TextInput
        accessibilityLabel={label}
        placeholder={t('fridge.add.placeholder')}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        autoCapitalize="none"
        value={text}
        onChangeText={setText}
        style={styles.input}
      />
      {search.isError && typed !== '' && <LoadError onRetry={() => void search.refetch()} />}
      {suggestions &&
        (suggestions.length === 0 ? (
          <Body muted>{t('fridge.suggestions.none', { text: typed })}</Body>
        ) : (
          <View accessibilityLabel={t('fridge.suggestions')} style={styles.row}>
            {suggestions.map((ingredient) => (
              <Button
                key={ingredient.id}
                variant="secondary"
                label={ingredient.name}
                onPress={() => {
                  onPick(ingredient);
                  setText('');
                }}
              />
            ))}
          </View>
        ))}
    </View>
  );
}

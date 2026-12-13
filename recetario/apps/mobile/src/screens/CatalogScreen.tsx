/**
 * Catálogo (HU-01, M1). Filtrar, buscar sin tildes y aplicar alergias lo hace la API (D1, D6):
 * aquí solo se envían los filtros y se muestra lo que llega. Los filtros siguen ahí al volver de
 * una receta, porque la pestaña no se desmonta.
 */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import {
  TAGS,
  difficultyLabel,
  tagLabel,
  useRecipes,
  type RecipeFilters,
  type RecipeSummary,
  type Tag,
} from '@recetario/client';
import { useRefreshOnFocus } from '../components/hooks.ts';
import {
  Body,
  Button,
  Card,
  Chip,
  ChipRow,
  Heading,
  LoadError,
  Loading,
  MaxMinutesPicker,
  Notice,
  TagList,
  colors,
  styles,
} from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';

const NO_FILTERS: Required<RecipeFilters> = { q: '', tags: [], maxMinutes: null };

export function CatalogScreen() {
  const { t, tp, language } = useI18n();
  const [filters, setFilters] = useState<Required<RecipeFilters>>(NO_FILTERS);
  const recipes = useRecipes(filters);
  useRefreshOnFocus(recipes.refetch);

  const toggleTag = (tag: Tag) =>
    setFilters((current) => ({
      ...current,
      tags: current.tags.includes(tag)
        ? current.tags.filter((other) => other !== tag)
        : TAGS.filter((other) => other === tag || current.tags.includes(other)),
    }));
  const hasFilters = filters.q !== '' || filters.tags.length > 0 || filters.maxMinutes !== null;

  const header = (
    <View style={styles.section}>
      <Heading>{t('nav.catalog')}</Heading>
      <TextInput
        accessibilityLabel={t('catalog.search')}
        placeholder={t('catalog.search')}
        placeholderTextColor={colors.muted}
        value={filters.q}
        onChangeText={(q) => setFilters((current) => ({ ...current, q }))}
        style={styles.input}
        returnKeyType="search"
      />
      <Body muted>{t('catalog.tags')}</Body>
      <ChipRow label={t('catalog.tags')}>
        {TAGS.map((tag) => (
          <Chip
            key={tag}
            label={tagLabel(language, tag)}
            selected={filters.tags.includes(tag)}
            onPress={() => toggleTag(tag)}
          />
        ))}
      </ChipRow>
      <MaxMinutesPicker
        label={t('catalog.maxMinutes')}
        value={filters.maxMinutes}
        onChange={(maxMinutes) => setFilters((current) => ({ ...current, maxMinutes }))}
      />
      {recipes.isPending ? (
        <Loading />
      ) : recipes.isError ? (
        <LoadError onRetry={() => void recipes.refetch()} />
      ) : recipes.data.recipes.length === 0 ? (
        <View style={styles.section}>
          <Notice>{t('catalog.empty')}</Notice>
          {hasFilters && (
            <Button
              variant="secondary"
              label={t('catalog.clearFilters')}
              onPress={() => setFilters(NO_FILTERS)}
            />
          )}
        </View>
      ) : (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {tp('catalog.count', recipes.data.recipes.length)}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      data={recipes.isSuccess ? recipes.data.recipes : []}
      keyExtractor={(recipe) => recipe.id}
      renderItem={({ item }) => <RecipeItem recipe={item} />}
    />
  );
}

/** Una receta de una lista: título, tiempo, dificultad y etiquetas (CA-01.1). */
export function RecipeItem({
  recipe,
  children,
}: {
  recipe: RecipeSummary;
  children?: ReactNode;
}) {
  const { t, language } = useI18n();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: recipe.id } })}
    >
      <Card>
        <Text style={[styles.body, { fontWeight: '600' }]}>{recipe.title}</Text>
        <Text style={styles.muted}>
          {t('common.minutes', { minutes: recipe.time_minutes })} ·{' '}
          {difficultyLabel(language, recipe.difficulty)}
        </Text>
        {children}
        <TagList tags={recipe.tags} />
      </Card>
    </Pressable>
  );
}

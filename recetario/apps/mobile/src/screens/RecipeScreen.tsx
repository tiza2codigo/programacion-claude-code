/**
 * Receta (HU-02, CA-11.7, M1). Se abre con las raciones del plan de la casa si lo hay y con la
 * nevera de la sesión, para marcar lo que falta. Escalar y marcar básicos o ausentes lo hace la
 * API (D1, D8): aquí solo se da formato y se traduce.
 */
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  difficultyLabel,
  formatQuantity,
  isApiError,
  useFridge,
  usePlan,
  useRecipe,
} from '@recetario/client';
import {
  Body,
  Button,
  Card,
  Heading,
  LoadError,
  Loading,
  Screen,
  ServingsControl,
  TagList,
  styles,
} from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';

export function RecipeScreen({ recipeId }: { recipeId: string }) {
  const { t, language } = useI18n();
  const router = useRouter();
  const fridge = useFridge();
  const plan = usePlan();
  const [chosenServings, setChosenServings] = useState<number | null>(null);
  const servings = chosenServings ?? plan.data?.plan?.servings ?? null;
  const recipe = useRecipe(
    recipeId,
    { servings, ...(fridge.length > 0 && { fridge }) },
    // Sin conexión, el plan puede fallar: la receta se pide igualmente.
    { enabled: !plan.isPending },
  );

  if (plan.isPending || recipe.isPending) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (recipe.isError) {
    return (
      <Screen>
        {isApiError(recipe.error, 404) ? (
          <>
            <Heading>{t('recipe.notFound')}</Heading>
            <Button variant="link" label={t('recipe.back')} onPress={() => router.back()} />
          </>
        ) : (
          <LoadError onRetry={() => void recipe.refetch()} />
        )}
      </Screen>
    );
  }

  const data = recipe.data;
  return (
    <Screen>
      <Stack.Screen options={{ title: data.title }} />
      <Heading>{data.title}</Heading>
      <Body>
        {t('recipe.time')}: {t('common.minutes', { minutes: data.time_minutes })}
      </Body>
      <Body>
        {t('recipe.difficulty')}: {difficultyLabel(language, data.difficulty)}
      </Body>
      <TagList tags={data.tags} />

      <ServingsControl
        label={t('common.servings')}
        value={data.servings}
        onChange={setChosenServings}
        disabled={recipe.isPlaceholderData}
      />

      <Heading level={2}>{t('recipe.ingredients')}</Heading>
      <Card>
        <View
          accessibilityLabel={t('recipe.ingredients')}
          accessibilityState={{ busy: recipe.isPlaceholderData }}
        >
          {data.ingredients.map((ingredient) => (
            <Text key={ingredient.ingredient_id} style={styles.body}>
              {ingredient.name} {formatQuantity(ingredient.quantity, ingredient.unit, language)}
              {ingredient.is_basic && <Text style={styles.badge}> {t('recipe.basic')}</Text>}
              {ingredient.missing === true && (
                <Text style={styles.badgeMissing}> {t('recipe.missing')}</Text>
              )}
            </Text>
          ))}
        </View>
      </Card>

      <Heading level={2}>{t('recipe.steps')}</Heading>
      <View accessibilityLabel={t('recipe.steps')} style={styles.section}>
        {data.steps.map((step, index) => (
          <Text key={index} style={styles.body}>
            {index + 1}. {step}
          </Text>
        ))}
      </View>
    </Screen>
  );
}

/**
 * Receta (HU-02, CA-11.7, W1). Se abre con las raciones del plan de la casa si lo hay y con la
 * nevera de la sesión, para marcar lo que falta. Escalar y marcar básicos o ausentes lo hace la
 * API (D1, D8): aquí solo se da formato y se traduce.
 */
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  difficultyLabel,
  formatQuantity,
  isApiError,
  useFridge,
  usePlan,
  useRecipe,
} from '@recetario/client';
import { LoadError, Loading, ServingsControl, TagList } from '../components/common.tsx';
import { useI18n } from '../i18n.tsx';

export function RecipePage() {
  const { t, language } = useI18n();
  const { recipeId = '' } = useParams();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '';
  const fridge = useFridge();
  const plan = usePlan();
  const [chosenServings, setChosenServings] = useState<number | null>(null);
  const servings = chosenServings ?? plan.data?.plan?.servings ?? null;
  const recipe = useRecipe(
    recipeId,
    { servings, ...(fridge.length > 0 && { fridge }) },
    { enabled: !plan.isPending },
  );

  const back = <Link to={`/catalog${from}`}>{t('recipe.back')}</Link>;

  if (plan.isPending || recipe.isPending) return <Loading />;
  if (recipe.isError) {
    if (isApiError(recipe.error, 404)) {
      return (
        <>
          <h1>{t('recipe.notFound')}</h1>
          {back}
        </>
      );
    }
    return <LoadError onRetry={() => void recipe.refetch()} />;
  }

  const data = recipe.data;
  return (
    <article>
      {back}
      <h1>{data.title}</h1>
      <dl>
        <dt>{t('recipe.time')}</dt>
        <dd>{t('common.minutes', { minutes: data.time_minutes })}</dd>
        <dt>{t('recipe.difficulty')}</dt>
        <dd>{difficultyLabel(language, data.difficulty)}</dd>
      </dl>
      <TagList tags={data.tags} />

      <ServingsControl
        label={t('common.servings')}
        value={data.servings}
        onChange={setChosenServings}
        disabled={recipe.isPlaceholderData}
      />

      <h2>{t('recipe.ingredients')}</h2>
      <ul aria-label={t('recipe.ingredients')} aria-busy={recipe.isPlaceholderData}>
        {data.ingredients.map((ingredient) => (
          <li key={ingredient.ingredient_id}>
            <span>{ingredient.name}</span>{' '}
            <span>{formatQuantity(ingredient.quantity, ingredient.unit, language)}</span>
            {ingredient.is_basic && <strong className="badge"> {t('recipe.basic')}</strong>}
            {ingredient.missing === true && (
              <strong className="badge badge-missing"> {t('recipe.missing')}</strong>
            )}
          </li>
        ))}
      </ul>

      <h2>{t('recipe.steps')}</h2>
      <ol aria-label={t('recipe.steps')}>
        {data.steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
    </article>
  );
}

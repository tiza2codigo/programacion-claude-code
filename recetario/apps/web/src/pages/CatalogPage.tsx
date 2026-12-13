/**
 * Catálogo (HU-01, W1). Los filtros viven en la URL para que «volver» desde una receta los
 * conserve. Filtrar, buscar sin tildes y aplicar alergias lo hace la API (D1, D6): aquí solo se
 * envían los filtros y se muestra lo que llega.
 */
import { Link, useSearchParams } from 'react-router';
import {
  TAGS,
  difficultyLabel,
  useRecipes,
  type RecipeFilters,
  type Tag,
} from '@recetario/client';
import { LoadError, Loading, MAX_MINUTES_OPTIONS, TagList } from '../components/common.tsx';
import { useI18n } from '../i18n.tsx';

function readFilters(params: URLSearchParams): Required<RecipeFilters> {
  const tags = params.getAll('tag').filter((tag): tag is Tag => TAGS.includes(tag as Tag));
  const max = Number(params.get('max'));
  return {
    q: params.get('q') ?? '',
    tags,
    maxMinutes: Number.isInteger(max) && max > 0 ? max : null,
  };
}

export function CatalogPage() {
  const { t, tp, language } = useI18n();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const recipes = useRecipes(filters);

  const update = (next: Partial<RecipeFilters>) => {
    const merged = { ...filters, ...next };
    const search = new URLSearchParams();
    if (merged.q) search.set('q', merged.q);
    for (const tag of merged.tags) search.append('tag', tag);
    if (merged.maxMinutes) search.set('max', String(merged.maxMinutes));
    setParams(search, { replace: true });
  };
  const toggleTag = (tag: Tag) =>
    update({
      tags: filters.tags.includes(tag)
        ? filters.tags.filter((other) => other !== tag)
        : TAGS.filter((other) => other === tag || filters.tags.includes(other)),
    });
  const hasFilters = filters.q !== '' || filters.tags.length > 0 || filters.maxMinutes !== null;

  return (
    <>
      <h1>{t('nav.catalog')}</h1>
      <form role="search" onSubmit={(event) => event.preventDefault()}>
        <label>
          {t('catalog.search')}
          <input
            type="search"
            value={filters.q}
            onChange={(event) => update({ q: event.target.value })}
          />
        </label>
        <fieldset>
          <legend>{t('catalog.tags')}</legend>
          {TAGS.map((tag) => (
            <label key={tag}>
              <input
                type="checkbox"
                checked={filters.tags.includes(tag)}
                onChange={() => toggleTag(tag)}
              />
              {t(`tag.${tag}`)}
            </label>
          ))}
        </fieldset>
        <label>
          {t('catalog.maxMinutes')}
          <select
            value={filters.maxMinutes ?? ''}
            onChange={(event) =>
              update({ maxMinutes: event.target.value ? Number(event.target.value) : null })
            }
          >
            <option value="">{t('common.noLimit')}</option>
            {MAX_MINUTES_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {t('common.minutes', { minutes })}
              </option>
            ))}
          </select>
        </label>
      </form>

      {recipes.isPending ? (
        <Loading />
      ) : recipes.isError ? (
        <LoadError onRetry={() => void recipes.refetch()} />
      ) : recipes.data.recipes.length === 0 ? (
        <div role="status">
          <p>{t('catalog.empty')}</p>
          {hasFilters && (
            <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              {t('catalog.clearFilters')}
            </button>
          )}
        </div>
      ) : (
        <>
          <p role="status">{tp('catalog.count', recipes.data.recipes.length)}</p>
          <ul aria-label={t('nav.catalog')} className="recipes">
            {recipes.data.recipes.map((recipe) => (
              <li key={recipe.id}>
                <Link to={`/catalog/${recipe.id}`} state={{ from: `?${params.toString()}` }}>
                  {recipe.title}
                </Link>
                <span>
                  {t('common.minutes', { minutes: recipe.time_minutes })} ·{' '}
                  {difficultyLabel(language, recipe.difficulty)}
                </span>
                <TagList tags={recipe.tags} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

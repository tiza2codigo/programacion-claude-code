/**
 * Nevera (W4): subir una foto o escribir los ingredientes a mano, corregir la lista y, al pulsar
 * «Buscar recetas», ver las recetas posibles y las de «Te falta poco» (HU-09, HU-10, HU-11).
 * Detectar, normalizar contra el catálogo, buscar ingredientes, emparejar, ordenar y aplicar las
 * alergias lo hacen `vision` y la API (D1, D10): la pantalla respeta el orden que llega.
 *
 * La foto solo viaja en la petición a `/vision/detect` (CA-09.1, CA-09.5): no se lee, no se
 * guarda en el navegador y la referencia al fichero se suelta en cuanto el análisis sale bien.
 * La lista que se corrige vive en el estado de la pantalla; «Buscar recetas» la deja como nevera
 * confirmada de la sesión (CA-10.4), solo en memoria (R5), y con ella se buscan las recetas.
 *
 * Sin servicio de visión (la versión publicada, D22) no se ofrece la foto: la pantalla abre
 * directamente la lista a mano (CA-10.5) y no hace ninguna petición a `/vision`.
 */
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import {
  difficultyLabel,
  formatList,
  useDetectIngredients,
  useFridge,
  useIngredientSearch,
  useMatches,
  useRecetario,
  type Ingredient,
  type Match,
} from '@recetario/client';
import { LoadError, Loading, Notice, TagList } from '../components/common.tsx';
import { useI18n } from '../i18n.tsx';

/** Lista que se está corrigiendo y de dónde sale (CA-10.5: a mano, la misma pantalla). */
type Draft = { id: number; source: 'photo' | 'manual'; ingredients: readonly Ingredient[] };

export function FridgePage({ vision = true }: { vision?: boolean }) {
  const { t } = useI18n();
  const { fridge } = useRecetario();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  // Solo mientras se analiza o hace falta «Reintentar» (CA-09.6).
  const pendingPhoto = useRef<File | null>(null);
  const detect = useDetectIngredients();
  const [draft, setDraft] = useState<Draft | null>(
    vision ? null : { id: 0, source: 'manual', ingredients: [] },
  );
  const drafts = useRef(0);
  const startDraft = (source: Draft['source'], ingredients: readonly Ingredient[]) =>
    setDraft({ id: ++drafts.current, source, ingredients });
  const [searched, setSearched] = useState(false);

  const analyze = (photo: File) => {
    pendingPhoto.current = photo;
    setDraft(null);
    setSearched(false);
    detect.mutate(photo, {
      onSuccess: (ingredients) => {
        pendingPhoto.current = null;
        startDraft('photo', ingredients);
      },
    });
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const photo = event.target.files?.[0];
    // Se vacía el campo para que el navegador no conserve el fichero y se pueda volver a elegir.
    event.target.value = '';
    if (photo) analyze(photo);
  };

  const retry = () => {
    if (pendingPhoto.current) analyze(pendingPhoto.current);
    else input.current?.click();
  };

  const typeByHand = () => {
    pendingPhoto.current = null;
    detect.reset();
    startDraft('manual', []);
    setSearched(false);
  };

  const confirm = (ingredients: readonly Ingredient[]) => {
    fridge.set(ingredients.map((ingredient) => ingredient.id));
    setSearched(true);
  };

  const manualButton = (
    <button type="button" onClick={typeByHand} disabled={detect.isPending}>
      {t('fridge.manual')}
    </button>
  );

  return (
    <>
      <h1>{t('nav.fridge')}</h1>
      {vision ? (
        <>
          <p>{t('fridge.intro')}</p>
          <p>
            <label htmlFor={inputId}>{t('fridge.photo')}</label>{' '}
            <input
              ref={input}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={detect.isPending}
              onChange={onPick}
            />
          </p>
          {!detect.isError && <p>{manualButton}</p>}
        </>
      ) : (
        <p>{t('fridge.intro.noVision')}</p>
      )}

      {detect.isPending && (
        <p role="status" aria-busy="true">
          <progress aria-label={t('fridge.analyzing')} /> {t('fridge.analyzing')}
        </p>
      )}

      {detect.isError && (
        <div role="alert">
          <p>{t('fridge.error')}</p>
          <button type="button" onClick={retry}>
            {t('common.retry')}
          </button>{' '}
          {manualButton}
        </div>
      )}

      {draft && (
        <FridgeEditor
          // Una lista nueva (otra foto, o a mano) empieza de cero.
          key={draft.id}
          draft={draft}
          onConfirm={confirm}
        />
      )}
      {searched && <ConfirmedRecipes />}
    </>
  );
}

/** Pantalla de corrección (HU-10): quitar, añadir del catálogo y confirmar. */
function FridgeEditor({
  draft,
  onConfirm,
}: {
  draft: Draft;
  onConfirm: (ingredients: readonly Ingredient[]) => void;
}) {
  const { t } = useI18n();
  const [ingredients, setIngredients] = useState(draft.ingredients);
  const headingId = useId();

  const remove = (id: string) =>
    setIngredients((current) => current.filter((ingredient) => ingredient.id !== id));
  // CA-10.3: un ingrediente que ya está no se duplica.
  const add = (ingredient: Ingredient) =>
    setIngredients((current) =>
      current.some((i) => i.id === ingredient.id) ? current : [...current, ingredient],
    );

  return (
    <>
      {draft.source === 'photo' && draft.ingredients.length === 0 && (
        <Notice>{t('fridge.noneDetected')}</Notice>
      )}
      <section aria-labelledby={headingId}>
        <h2 id={headingId}>
          {t(draft.source === 'photo' ? 'fridge.detected' : 'fridge.manual.title')}
        </h2>
        {ingredients.length === 0 ? (
          <p>{t('fridge.list.empty')}</p>
        ) : (
          <ul className="fridge-list">
            {ingredients.map((ingredient) => (
              <li key={ingredient.id}>
                <span>{ingredient.name}</span>{' '}
                <button
                  type="button"
                  aria-label={t('fridge.remove', { name: ingredient.name })}
                  title={t('fridge.remove', { name: ingredient.name })}
                  onClick={() => remove(ingredient.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <IngredientPicker onPick={add} />
        <p>
          <button
            type="button"
            disabled={ingredients.length === 0}
            onClick={() => onConfirm(ingredients)}
          >
            {t('fridge.search')}
          </button>
        </p>
      </section>
    </>
  );
}

/** Buscador que solo propone ingredientes del catálogo, los que devuelve la API (CA-10.2). */
function IngredientPicker({ onPick }: { onPick: (ingredient: Ingredient) => void }) {
  const { t } = useI18n();
  const inputId = useId();
  const [text, setText] = useState('');
  const search = useIngredientSearch(text);
  const typed = text.trim();
  const suggestions = typed ? search.data?.ingredients : undefined;

  return (
    <div className="ingredient-picker">
      <p>
        <label htmlFor={inputId}>{t('fridge.add')}</label>{' '}
        <input
          id={inputId}
          type="search"
          autoComplete="off"
          placeholder={t('fridge.add.placeholder')}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </p>
      {search.isError && typed && <LoadError onRetry={() => void search.refetch()} />}
      {suggestions &&
        (suggestions.length === 0 ? (
          <p>{t('fridge.suggestions.none', { text: typed })}</p>
        ) : (
          <ul aria-label={t('fridge.suggestions')} className="suggestions">
            {suggestions.map((ingredient) => (
              <li key={ingredient.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(ingredient);
                    setText('');
                  }}
                >
                  {ingredient.name}
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

/** Recetas con la nevera confirmada de la sesión (CA-10.4, HU-11). */
function ConfirmedRecipes() {
  return <Recipes fridge={useFridge()} />;
}

function Recipes({ fridge }: { fridge: readonly string[] }) {
  const { t } = useI18n();
  const matches = useMatches(fridge);

  if (matches.isPending) return <Loading />;
  if (matches.isError) return <LoadError onRetry={() => void matches.refetch()} />;

  const { possible, almost } = matches.data;
  if (possible.length === 0 && almost.length === 0) {
    return <Notice>{t('fridge.noRecipes')}</Notice>;
  }
  return (
    <>
      <section aria-labelledby="fridge-possible">
        <h2 id="fridge-possible">{t('fridge.possible')}</h2>
        {possible.length === 0 ? (
          <p>{t('fridge.possible.empty')}</p>
        ) : (
          <MatchList matches={possible} label={t('fridge.possible')} />
        )}
      </section>
      {almost.length > 0 && (
        <section aria-labelledby="fridge-almost">
          <h2 id="fridge-almost">{t('fridge.almost')}</h2>
          <MatchList matches={almost} label={t('fridge.almost')} />
        </section>
      )}
    </>
  );
}

function MatchList({ matches, label }: { matches: readonly Match[]; label: string }) {
  const { t, language } = useI18n();
  return (
    <ul aria-label={label} className="recipes">
      {matches.map(({ recipe, missing }) => (
        <li key={recipe.id}>
          <Link to={`/catalog/${recipe.id}`}>{recipe.title}</Link>
          <span>
            {t('common.minutes', { minutes: recipe.time_minutes })} ·{' '}
            {difficultyLabel(language, recipe.difficulty)}
          </span>
          {missing.length > 0 && (
            <p>
              {t('fridge.missing', {
                names: formatList(
                  missing.map((ingredient) => ingredient.name),
                  language,
                ),
              })}
            </p>
          )}
          <TagList tags={recipe.tags} />
        </li>
      ))}
    </ul>
  );
}

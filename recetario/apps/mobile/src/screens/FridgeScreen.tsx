/**
 * Nevera (M4): hacer una foto (o elegirla de la galería) o escribir los ingredientes a mano,
 * corregir la lista y, al pulsar «Buscar recetas», ver las recetas posibles y las de «Te falta
 * poco» (HU-09, HU-10, HU-11). Es la misma corrección que en la web: detectar, normalizar contra
 * el catálogo, buscar ingredientes, emparejar, ordenar y aplicar las alergias lo hacen `vision` y
 * la API (D1, D10); la pantalla respeta el orden que llega.
 *
 * La foto solo viaja en la petición a `/vision/detect` del servidor de casa (CA-09.1) y su copia
 * temporal se borra al terminar, bien o mal (CA-09.5). Por eso «Reintentar» vuelve a abrir la
 * cámara o la galería: no queda ninguna foto guardada que reenviar.
 */
import { useRef, useState } from 'react';
import { View } from 'react-native';
import {
  formatList,
  useDetectIngredients,
  useFridge,
  useMatches,
  useRecetario,
  type Ingredient,
  type Match,
} from '@recetario/client';
import { IngredientPicker } from '../components/IngredientPicker.tsx';
import {
  Body,
  Button,
  Heading,
  LoadError,
  Loading,
  Notice,
  Screen,
  styles,
} from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';
import { discardPhoto, pickPhoto, type PhotoSource } from '../photo.ts';
import { RecipeItem } from './CatalogScreen.tsx';

/** Lista que se está corrigiendo y de dónde sale (CA-10.5: a mano, la misma pantalla). */
type Draft = { id: number; source: 'photo' | 'manual'; ingredients: readonly Ingredient[] };

export function FridgeScreen() {
  const { t } = useI18n();
  const { fridge } = useRecetario();
  const detect = useDetectIngredients();
  const [draft, setDraft] = useState<Draft | null>(null);
  const drafts = useRef(0);
  const startDraft = (source: Draft['source'], ingredients: readonly Ingredient[]) =>
    setDraft({ id: ++drafts.current, source, ingredients });
  const [searched, setSearched] = useState(false);
  const [picking, setPicking] = useState(false);
  const [denied, setDenied] = useState<PhotoSource | null>(null);
  const lastSource = useRef<PhotoSource>('camera');

  const analyze = async (source: PhotoSource) => {
    lastSource.current = source;
    setDenied(null);
    setPicking(true);
    const picked = await pickPhoto(source).finally(() => setPicking(false));
    if (picked.status === 'denied') {
      setDenied(source);
      return;
    }
    if (picked.status === 'canceled') return;
    setDraft(null);
    setSearched(false);
    try {
      startDraft('photo', await detect.mutateAsync(picked.photo));
    } catch {
      // El error se ve en pantalla con «Reintentar» y «Escribir ingredientes a mano» (CA-09.6).
    } finally {
      discardPhoto(picked.photo.uri);
    }
  };

  const typeByHand = () => {
    detect.reset();
    setDenied(null);
    startDraft('manual', []);
    setSearched(false);
  };

  const confirm = (ingredients: readonly Ingredient[]) => {
    fridge.set(ingredients.map((ingredient) => ingredient.id));
    setSearched(true);
  };

  const busy = picking || detect.isPending;
  const manualButton = (
    <Button
      variant="secondary"
      label={t('fridge.manual')}
      disabled={detect.isPending}
      onPress={typeByHand}
    />
  );

  return (
    <Screen>
      <Heading>{t('nav.fridge')}</Heading>
      <Body>{t('fridge.intro.camera')}</Body>
      <View style={styles.row}>
        <Button label={t('fridge.camera')} disabled={busy} onPress={() => void analyze('camera')} />
        <Button
          variant="secondary"
          label={t('fridge.gallery')}
          disabled={busy}
          onPress={() => void analyze('gallery')}
        />
      </View>
      {!detect.isError && manualButton}

      {denied && (
        <Notice tone="alert">
          {t(denied === 'camera' ? 'fridge.permission.camera' : 'fridge.permission.gallery')}
        </Notice>
      )}

      {detect.isPending && <Loading label={t('fridge.analyzing')} />}

      {detect.isError && (
        <View style={styles.section}>
          <Notice tone="alert">{t('fridge.error')}</Notice>
          <View style={styles.row}>
            <Button label={t('common.retry')} onPress={() => void analyze(lastSource.current)} />
            {manualButton}
          </View>
        </View>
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
    </Screen>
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

  const remove = (id: string) =>
    setIngredients((current) => current.filter((ingredient) => ingredient.id !== id));
  // CA-10.3: un ingrediente que ya está no se duplica.
  const add = (ingredient: Ingredient) =>
    setIngredients((current) =>
      current.some((i) => i.id === ingredient.id) ? current : [...current, ingredient],
    );
  const title = t(draft.source === 'photo' ? 'fridge.detected' : 'fridge.manual.title');

  return (
    <View style={styles.section}>
      {draft.source === 'photo' && draft.ingredients.length === 0 && (
        <Notice>{t('fridge.noneDetected')}</Notice>
      )}
      <Heading level={2}>{title}</Heading>
      {ingredients.length === 0 ? (
        <Body muted>{t('fridge.list.empty')}</Body>
      ) : (
        <View accessibilityLabel={title} style={styles.row}>
          {ingredients.map((ingredient) => (
            <Button
              key={ingredient.id}
              variant="secondary"
              label={`${ingredient.name}  ×`}
              accessibilityLabel={t('fridge.remove', { name: ingredient.name })}
              onPress={() => remove(ingredient.id)}
            />
          ))}
        </View>
      )}
      <IngredientPicker label={t('fridge.add')} onPick={add} />
      <Button
        label={t('fridge.search')}
        disabled={ingredients.length === 0}
        onPress={() => onConfirm(ingredients)}
      />
    </View>
  );
}

/** Recetas con la nevera confirmada de la sesión (CA-10.4, HU-11). */
function ConfirmedRecipes() {
  const { t } = useI18n();
  const matches = useMatches(useFridge());

  if (matches.isPending) return <Loading />;
  if (matches.isError) return <LoadError onRetry={() => void matches.refetch()} />;

  const { possible, almost } = matches.data;
  // CA-11.6: la lista sigue ahí arriba para volver a corregirla.
  if (possible.length === 0 && almost.length === 0) {
    return <Notice>{t('fridge.noRecipes')}</Notice>;
  }
  return (
    <>
      <View style={styles.section}>
        <Heading level={2}>{t('fridge.possible')}</Heading>
        {possible.length === 0 ? (
          <Body muted>{t('fridge.possible.empty')}</Body>
        ) : (
          <MatchList matches={possible} label={t('fridge.possible')} />
        )}
      </View>
      {almost.length > 0 && (
        <View style={styles.section}>
          <Heading level={2}>{t('fridge.almost')}</Heading>
          <MatchList matches={almost} label={t('fridge.almost')} />
        </View>
      )}
    </>
  );
}

function MatchList({ matches, label }: { matches: readonly Match[]; label: string }) {
  const { t, language } = useI18n();
  return (
    <View accessibilityLabel={label} style={styles.section}>
      {matches.map(({ recipe, missing }) => (
        <RecipeItem key={recipe.id} recipe={recipe}>
          {missing.length > 0 && (
            <Body>
              {t('fridge.missing', {
                names: formatList(
                  missing.map((ingredient) => ingredient.name),
                  language,
                ),
              })}
            </Body>
          )}
        </RecipeItem>
      ))}
    </View>
  );
}

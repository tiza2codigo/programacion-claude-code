/**
 * Plan de la casa (HU-03, HU-04, HU-05, M2). Generar, cambiar comidas y escalar lo hace la API
 * (D1, D9); la pantalla envía las preferencias, pide confirmación y traduce los códigos.
 * Sin conexión muestra el último plan guardado, en solo lectura (CA-05.3), y al volver a la
 * pantalla o a la app lo vuelve a pedir (CA-05.4).
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import {
  PLAN_TAGS,
  SLOTS,
  dayLabel,
  isApiError,
  notEnoughRecipes,
  slotLabel,
  tagLabel,
  useCandidates,
  useCreatePlan,
  useLoadExamplePlan,
  usePlan,
  useSwapMeal,
  useUpdatePlanServings,
  type Day,
  type Plan,
  type PlanPrefs,
  type PlanTag,
  type Slot,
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
  Screen,
  ServingsControl,
  styles,
} from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';

const DEFAULT_SERVINGS = 2;

export function PlanScreen() {
  const { t } = useI18n();
  const query = usePlan();
  useRefreshOnFocus(query.refetch);

  const heading = <Heading>{t('nav.plan')}</Heading>;
  if (query.isPending) {
    return (
      <Screen>
        {heading}
        <Loading />
      </Screen>
    );
  }
  if (query.isError) {
    return (
      <Screen>
        {heading}
        <LoadError onRetry={() => void query.refetch()} />
      </Screen>
    );
  }

  const { plan, offline } = query.data;
  return (
    <Screen>
      {heading}
      {offline && <Notice>{t('plan.offline')}</Notice>}
      {plan ? <HouseholdPlan plan={plan} readOnly={offline} /> : <NoPlan />}
      {!offline && (
        <View style={styles.section}>
          <Heading level={2}>{plan ? t('plan.newPlan') : t('plan.generate')}</Heading>
          <PlanForm key={plan?.updated_at ?? 'none'} plan={plan} />
        </View>
      )}
    </Screen>
  );
}

function NoPlan() {
  const { t } = useI18n();
  const loadExample = useLoadExamplePlan();
  return (
    <View style={styles.section}>
      <Body>{t('plan.empty')}</Body>
      <Button
        variant="secondary"
        label={t('plan.loadExample')}
        disabled={loadExample.isPending}
        onPress={() => loadExample.mutate()}
      />
      {loadExample.isError && <Notice tone="alert">{t('common.error')}</Notice>}
    </View>
  );
}

function PrefsSummary({ prefs }: { prefs: PlanPrefs }) {
  const { t, language } = useI18n();
  const parts = [
    ...(prefs.tags ?? []).map((tag) => tagLabel(language, tag)),
    ...(prefs.max_minutes ? [t('plan.prefs.upTo', { minutes: prefs.max_minutes })] : []),
  ];
  return (
    <Body muted>
      {t('plan.prefs.title')}: {parts.length > 0 ? parts.join(' · ') : t('plan.prefs.none')}
    </Body>
  );
}

type SlotRef = { day: Day; slot: Slot };

function HouseholdPlan({ plan, readOnly }: { plan: Plan; readOnly: boolean }) {
  const { t, language } = useI18n();
  const router = useRouter();
  const updateServings = useUpdatePlanServings();
  const [swapping, setSwapping] = useState<SlotRef | null>(null);

  return (
    <View style={styles.section}>
      <PrefsSummary prefs={plan.prefs} />
      <ServingsControl
        label={t('plan.servings')}
        value={plan.servings}
        disabled={readOnly || updateServings.isPending}
        onChange={(servings) => updateServings.mutate(servings)}
      />
      {updateServings.isError && <Notice tone="alert">{t('common.error')}</Notice>}

      {plan.days.map((day) => (
        <Card key={day.day} label={dayLabel(language, day.day)}>
          <Heading level={3}>{dayLabel(language, day.day)}</Heading>
          {SLOTS.map((slot) => {
            const meal = day[slot];
            return (
              <View key={slot} accessibilityLabel={slotLabel(language, slot)} style={styles.row}>
                <Text style={styles.muted}>{slotLabel(language, slot)}</Text>
                <Pressable
                  accessibilityRole="link"
                  style={{ flexShrink: 1 }}
                  onPress={() =>
                    router.push({ pathname: '/recipe/[id]', params: { id: meal.recipe_id } })
                  }
                >
                  <Text style={[styles.body, { fontWeight: '600' }]}>{meal.title}</Text>
                </Pressable>
                <Text style={styles.muted}>
                  {t('common.minutes', { minutes: meal.time_minutes })}
                </Text>
                {!readOnly && (
                  <Button
                    variant="secondary"
                    label={t('plan.swap')}
                    accessibilityLabel={t('plan.swap.label', {
                      day: dayLabel(language, day.day),
                      slot: slotLabel(language, slot),
                    })}
                    onPress={() => setSwapping({ day: day.day, slot })}
                  />
                )}
              </View>
            );
          })}
        </Card>
      ))}

      {swapping && !readOnly && (
        <SwapPanel
          key={`${swapping.day}-${swapping.slot}`}
          target={swapping}
          onDone={() => setSwapping(null)}
        />
      )}
    </View>
  );
}

/** Cambiar una comida: propuesta automática o una receta de la lista (CA-04.3). */
function SwapPanel({ target, onDone }: { target: SlotRef; onDone: () => void }) {
  const { t, language } = useI18n();
  const candidates = useCandidates(target.day, target.slot);
  const swap = useSwapMeal();
  const noCandidates =
    (isApiError(swap.error, 409) && swap.error.code === 'no_candidates') ||
    candidates.data?.recipes.length === 0;
  const title = t('plan.swap.title', {
    day: dayLabel(language, target.day),
    slot: slotLabel(language, target.slot),
  });

  const choose = (recipeId: string | null) =>
    swap.mutate({ ...target, recipe_id: recipeId }, { onSuccess: onDone });

  return (
    <Modal visible animationType="slide" onRequestClose={onDone} accessibilityLabel={title}>
      <Screen>
        <Heading level={2}>{title}</Heading>
        {noCandidates ? (
          <Notice tone="alert">{t('plan.swap.noCandidates')}</Notice>
        ) : (
          <>
            {swap.isError && <Notice tone="alert">{t('common.error')}</Notice>}
            <Button
              label={t('plan.swap.auto')}
              disabled={swap.isPending}
              onPress={() => choose(null)}
            />
            <Heading level={3}>{t('plan.swap.choose')}</Heading>
            {candidates.isPending ? (
              <Loading />
            ) : candidates.isError ? (
              <LoadError onRetry={() => void candidates.refetch()} />
            ) : (
              <View accessibilityLabel={t('plan.swap.choose')} style={styles.section}>
                {candidates.data.recipes.map((recipe) => (
                  <Card key={recipe.id}>
                    <Text style={styles.body}>{recipe.title}</Text>
                    <View style={styles.row}>
                      <Text style={styles.muted}>
                        {t('common.minutes', { minutes: recipe.time_minutes })}
                      </Text>
                      <Button
                        variant="secondary"
                        label={t('plan.swap.pick')}
                        accessibilityLabel={`${t('plan.swap.pick')}: ${recipe.title}`}
                        disabled={swap.isPending}
                        onPress={() => choose(recipe.id)}
                      />
                    </View>
                  </Card>
                ))}
              </View>
            )}
          </>
        )}
        <Button variant="secondary" label={t('common.cancel')} onPress={onDone} />
      </Screen>
    </Modal>
  );
}

/** Generar el plan (CA-03.1), con confirmación si ya hay uno (CA-03.6). */
function PlanForm({ plan }: { plan: Plan | null }) {
  const { t, language } = useI18n();
  const create = useCreatePlan();
  const [tags, setTags] = useState<PlanTag[]>(plan?.prefs.tags ?? []);
  const [maxMinutes, setMaxMinutes] = useState<number | null>(plan?.prefs.max_minutes ?? null);
  const [servings, setServings] = useState(plan?.servings ?? DEFAULT_SERVINGS);
  const [confirming, setConfirming] = useState(false);

  const generate = (replace: boolean) => {
    setConfirming(false);
    create.mutate(
      { prefs: { tags, max_minutes: maxMinutes }, servings, replace },
      {
        onError: (error) => {
          // Otro dispositivo ha creado un plan mientras tanto (R6): también se confirma.
          if (isApiError(error, 409) && error.code === 'plan_exists') setConfirming(true);
        },
      },
    );
  };
  const submit = () => {
    if (plan) setConfirming(true);
    else generate(false);
  };
  const toggle = (tag: PlanTag) =>
    setTags((current) =>
      current.includes(tag)
        ? current.filter((other) => other !== tag)
        : PLAN_TAGS.filter((other) => other === tag || current.includes(other)),
    );

  const notEnough = notEnoughRecipes(create.error);
  const otherError = create.isError && !notEnough && !isApiError(create.error, 409);

  return (
    <View style={styles.section}>
      <Body muted>{t('plan.prefs.tags')}</Body>
      <ChipRow label={t('plan.prefs.tags')}>
        {PLAN_TAGS.map((tag) => (
          <Chip
            key={tag}
            label={tagLabel(language, tag)}
            selected={tags.includes(tag)}
            onPress={() => toggle(tag)}
          />
        ))}
      </ChipRow>
      <MaxMinutesPicker
        label={t('plan.prefs.maxMinutes')}
        value={maxMinutes}
        onChange={setMaxMinutes}
      />
      <ServingsControl label={t('plan.servings')} value={servings} onChange={setServings} />

      {notEnough && (
        <Notice tone="alert">
          {t('plan.notEnough', { available: notEnough.available, needed: notEnough.needed })}
        </Notice>
      )}
      {otherError && <Notice tone="alert">{t('common.error')}</Notice>}

      {confirming ? (
        <Card>
          <View accessibilityRole="alert">
            <Body>{t('plan.replace.question')}</Body>
          </View>
          <View style={styles.row}>
            <Button label={t('plan.replace.confirm')} onPress={() => generate(true)} />
            <Button
              variant="secondary"
              label={t('common.cancel')}
              onPress={() => setConfirming(false)}
            />
          </View>
        </Card>
      ) : (
        <Button label={t('plan.generate')} disabled={create.isPending} onPress={submit} />
      )}
    </View>
  );
}

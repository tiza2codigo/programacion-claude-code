/**
 * Plan de la casa (HU-03, HU-04, HU-05, W2). Generar, cambiar comidas y escalar lo hace la API
 * (D1, D9); la pantalla envía las preferencias, pide confirmación y traduce los códigos.
 * Sin conexión muestra el último plan guardado, en solo lectura (CA-05.3).
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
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
import {
  LoadError,
  Loading,
  MAX_MINUTES_OPTIONS,
  Notice,
  ServingsControl,
} from '../components/common.tsx';
import { useI18n } from '../i18n.tsx';

const DEFAULT_SERVINGS = 2;

export function PlanPage() {
  const { t } = useI18n();
  const query = usePlan();

  const heading = <h1>{t('nav.plan')}</h1>;
  if (query.isPending) {
    return (
      <>
        {heading}
        <Loading />
      </>
    );
  }
  if (query.isError) {
    return (
      <>
        {heading}
        <LoadError onRetry={() => void query.refetch()} />
      </>
    );
  }

  const { plan, offline } = query.data;
  return (
    <>
      {heading}
      {offline && <Notice>{t('plan.offline')}</Notice>}
      {plan ? <HouseholdPlan plan={plan} readOnly={offline} /> : <NoPlan />}
      {!offline && (
        <section aria-labelledby="new-plan">
          <h2 id="new-plan">{plan ? t('plan.newPlan') : t('plan.generate')}</h2>
          <PlanForm key={plan?.updated_at ?? 'none'} plan={plan} />
        </section>
      )}
    </>
  );
}

function NoPlan() {
  const { t } = useI18n();
  const loadExample = useLoadExamplePlan();
  return (
    <>
      <p>{t('plan.empty')}</p>
      <button type="button" disabled={loadExample.isPending} onClick={() => loadExample.mutate()}>
        {t('plan.loadExample')}
      </button>
      {loadExample.isError && <Notice tone="alert">{t('common.error')}</Notice>}
    </>
  );
}

function PrefsSummary({ prefs }: { prefs: PlanPrefs }) {
  const { t, language } = useI18n();
  const parts = [
    ...(prefs.tags ?? []).map((tag) => tagLabel(language, tag)),
    ...(prefs.max_minutes ? [t('plan.prefs.upTo', { minutes: prefs.max_minutes })] : []),
  ];
  return (
    <p>
      {t('plan.prefs.title')}: {parts.length > 0 ? parts.join(' · ') : t('plan.prefs.none')}
    </p>
  );
}

type SlotRef = { day: Day; slot: Slot };

function HouseholdPlan({ plan, readOnly }: { plan: Plan; readOnly: boolean }) {
  const { t, language } = useI18n();
  const updateServings = useUpdatePlanServings();
  const [swapping, setSwapping] = useState<SlotRef | null>(null);

  return (
    <>
      <PrefsSummary prefs={plan.prefs} />
      <ServingsControl
        label={t('plan.servings')}
        value={plan.servings}
        disabled={readOnly || updateServings.isPending}
        onChange={(servings) => updateServings.mutate(servings)}
      />
      {updateServings.isError && <Notice tone="alert">{t('common.error')}</Notice>}

      <table>
        <thead>
          <tr>
            <th scope="col">{t('plan.day')}</th>
            {SLOTS.map((slot) => (
              <th key={slot} scope="col">
                {slotLabel(language, slot)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {plan.days.map((day) => (
            <tr key={day.day}>
              <th scope="row">{dayLabel(language, day.day)}</th>
              {SLOTS.map((slot) => {
                const meal = day[slot];
                return (
                  <td key={slot}>
                    <Link to={`/catalog/${meal.recipe_id}`}>{meal.title}</Link>{' '}
                    <span>{t('common.minutes', { minutes: meal.time_minutes })}</span>
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label={t('plan.swap.label', {
                          day: dayLabel(language, day.day),
                          slot: slotLabel(language, slot),
                        })}
                        onClick={() => setSwapping({ day: day.day, slot })}
                      >
                        {t('plan.swap')}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {swapping && !readOnly && (
        <SwapPanel
          key={`${swapping.day}-${swapping.slot}`}
          target={swapping}
          onDone={() => setSwapping(null)}
        />
      )}
    </>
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
    <section role="dialog" aria-label={title}>
      <h2>{title}</h2>
      {noCandidates ? (
        <Notice tone="alert">{t('plan.swap.noCandidates')}</Notice>
      ) : (
        <>
          {swap.isError && <Notice tone="alert">{t('common.error')}</Notice>}
          <button type="button" disabled={swap.isPending} onClick={() => choose(null)}>
            {t('plan.swap.auto')}
          </button>
          <h3>{t('plan.swap.choose')}</h3>
          {candidates.isPending ? (
            <Loading />
          ) : candidates.isError ? (
            <LoadError onRetry={() => void candidates.refetch()} />
          ) : (
            <ul aria-label={t('plan.swap.choose')}>
              {candidates.data.recipes.map((recipe) => (
                <li key={recipe.id}>
                  <span>{recipe.title}</span>{' '}
                  <span>{t('common.minutes', { minutes: recipe.time_minutes })}</span>{' '}
                  <button type="button" disabled={swap.isPending} onClick={() => choose(recipe.id)}>
                    {t('plan.swap.pick')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <button type="button" onClick={onDone}>
        {t('common.cancel')}
      </button>
    </section>
  );
}

/** Generar el plan (CA-03.1), con confirmación si ya hay uno (CA-03.6). */
function PlanForm({ plan }: { plan: Plan | null }) {
  const { t } = useI18n();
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
  const submit = (event: FormEvent) => {
    event.preventDefault();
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
    <form onSubmit={submit}>
      <fieldset>
        <legend>{t('plan.prefs.tags')}</legend>
        {PLAN_TAGS.map((tag) => (
          <label key={tag}>
            <input type="checkbox" checked={tags.includes(tag)} onChange={() => toggle(tag)} />
            {t(`tag.${tag}`)}
          </label>
        ))}
      </fieldset>
      <label>
        {t('plan.prefs.maxMinutes')}
        <select
          value={maxMinutes ?? ''}
          onChange={(event) => setMaxMinutes(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">{t('common.noLimit')}</option>
          {MAX_MINUTES_OPTIONS.map((minutes) => (
            <option key={minutes} value={minutes}>
              {t('common.minutes', { minutes })}
            </option>
          ))}
        </select>
      </label>
      <ServingsControl label={t('plan.servings')} value={servings} onChange={setServings} />

      {notEnough && (
        <Notice tone="alert">
          {t('plan.notEnough', { available: notEnough.available, needed: notEnough.needed })}
        </Notice>
      )}
      {otherError && <Notice tone="alert">{t('common.error')}</Notice>}

      {confirming ? (
        <div role="alertdialog" aria-label={t('plan.replace.question')}>
          <p>{t('plan.replace.question')}</p>
          <button type="button" onClick={() => generate(true)}>
            {t('plan.replace.confirm')}
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <button type="submit" disabled={create.isPending}>
          {t('plan.generate')}
        </button>
      )}
    </form>
  );
}

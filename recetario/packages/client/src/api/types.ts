/**
 * Alias de los tipos generados del contrato (`contracts/openapi-api.json`).
 * `schema.ts` se genera con `pnpm --filter @recetario/client generate`; no se edita a mano.
 */
import type { components, operations, paths } from './schema.ts';
import type { components as visionComponents } from './vision-schema.ts';

export type { components, operations, paths };

type Schemas = components['schemas'];

export type Ingredient = Schemas['Ingredient'];
export type IngredientList = Schemas['IngredientList'];
export type ResolveRequest = Schemas['ResolveRequest'];
export type ResolveResponse = Schemas['ResolveResponse'];
export type RecipeSummary = Schemas['RecipeSummary'];
export type RecipeList = Schemas['RecipeList'];
export type RecipeIngredient = Schemas['RecipeIngredient'];
export type RecipeDetail = Schemas['RecipeDetail'];
export type PlanPrefs = Schemas['PlanPrefs'];
export type PlanMeal = Schemas['PlanMeal'];
export type PlanDay = Schemas['PlanDay'];
export type Plan = Schemas['Plan'];
export type PlanCreate = Schemas['PlanCreate'];
export type PlanUpdate = Schemas['PlanUpdate'];
export type SwapRequest = Schemas['SwapRequest'];
export type Candidates = Schemas['Candidates'];
export type Allergies = Schemas['Allergies'];
export type ShoppingListRequest = Schemas['ShoppingListRequest'];
export type ShoppingItem = Schemas['ShoppingItem'];
export type ShoppingGroup = Schemas['ShoppingGroup'];
export type ShoppingList = Schemas['ShoppingList'];
export type MatchesRequest = Schemas['MatchesRequest'];
export type MissingIngredient = Schemas['MissingIngredient'];
export type Match = Schemas['Match'];
export type Matches = Schemas['Matches'];
export type Health = Schemas['Health'];
export type ErrorResponse = Schemas['ErrorResponse'];
export type NotEnoughRecipesResponse = Schemas['NotEnoughRecipesResponse'];

// Códigos que devuelve la API y que el cliente traduce (D8).
export type Tag = RecipeSummary['tags'][number];
export type PlanTag = NonNullable<PlanPrefs['tags']>[number];
export type Unit = Ingredient['unit'];
export type Difficulty = RecipeSummary['difficulty'];
export type CategoryId = Ingredient['category'];
export type Day = PlanDay['day'];
export type Slot = Candidates['slot'];
export type ErrorCode = Schemas['ErrorDetail']['code'];

// Servicio de visión (`contracts/openapi-vision.json`).
type VisionSchemas = visionComponents['schemas'];
export type DetectResponse = VisionSchemas['DetectResponse'];
export type VisionHealth = VisionSchemas['VisionHealth'];
export type VisionErrorCode = VisionSchemas['VisionErrorDetail']['code'];

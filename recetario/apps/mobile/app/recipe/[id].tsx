import { useLocalSearchParams } from 'expo-router';
import { RecipeScreen } from '../../src/screens/RecipeScreen.tsx';

export default function RecipeRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RecipeScreen recipeId={id ?? ''} />;
}

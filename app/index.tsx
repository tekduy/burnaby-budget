import { Redirect } from 'expo-router';

import { LoadingScreen } from '../src/components/LoadingScreen';
import { useBudgetData } from '../src/context/BudgetDataContext';

export default function IndexRoute() {
  const { isReady } = useBudgetData();

  if (!isReady) {
    return <LoadingScreen label="Loading your budget" />;
  }

  return <Redirect href="/overview" />;
}

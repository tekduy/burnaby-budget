import { Slot, usePathname } from 'expo-router';

import { AppShell } from '../../src/components/AppShell';
import { LoadingScreen } from '../../src/components/LoadingScreen';
import { useBudgetData } from '../../src/context/BudgetDataContext';

export default function AppLayout() {
  const pathname = usePathname();
  const { isReady } = useBudgetData();

  if (!isReady) {
    return <LoadingScreen label="Loading your budget" />;
  }

  return (
    <AppShell pathname={pathname}>
      <Slot />
    </AppShell>
  );
}

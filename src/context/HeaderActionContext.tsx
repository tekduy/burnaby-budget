import { createContext, useContext, useMemo, useState, type PropsWithChildren } from 'react';

export type HeaderAction = {
  label: string;
  onPress: () => void;
};

type HeaderActionContextValue = {
  action: HeaderAction | null;
  setAction: (action: HeaderAction | null) => void;
};

const HeaderActionContext = createContext<HeaderActionContextValue | null>(null);

export function HeaderActionProvider({ children }: PropsWithChildren) {
  const [action, setAction] = useState<HeaderAction | null>(null);

  const value = useMemo<HeaderActionContextValue>(
    () => ({
      action,
      setAction,
    }),
    [action]
  );

  return <HeaderActionContext.Provider value={value}>{children}</HeaderActionContext.Provider>;
}

export function useHeaderAction() {
  const context = useContext(HeaderActionContext);

  if (!context) {
    throw new Error('useHeaderAction must be used inside HeaderActionProvider.');
  }

  return context;
}

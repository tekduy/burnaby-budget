import { Ionicons } from '@expo/vector-icons';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from './AppThemeContext';

type ToastTone = 'success' | 'error' | 'info';

type ToastInput = {
  durationMs?: number;
  message: string;
  tone?: ToastTone;
};

type ToastState = Required<ToastInput> & {
  hostId: string;
  id: number;
};

type ToastContextValue = {
  hideToast: () => void;
  registerHost: (hostId: string) => void;
  showToastForHost: (hostId: string, input: ToastInput) => void;
  toast: ToastState | null;
  unregisterHost: (hostId: string) => void;
};

const ROOT_TOAST_HOST = 'toast-root';
const ROOT_TOAST_BOTTOM_OFFSET = 84;
const ToastContext = createContext<ToastContextValue | null>(null);
const ToastHostContext = createContext(ROOT_TOAST_HOST);

export function ToastProvider({ children }: PropsWithChildren) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [registeredHosts, setRegisteredHosts] = useState(() => new Set([ROOT_TOAST_HOST]));
  const nextId = useRef(0);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timeout = setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, toast.durationMs);

    return () => {
      clearTimeout(timeout);
    };
  }, [toast]);

  const hideToast = useCallback(() => {
    setToast(null);
  }, []);

  const registerHost = useCallback((hostId: string) => {
    setRegisteredHosts((current) => {
      if (current.has(hostId)) {
        return current;
      }

      const next = new Set(current);
      next.add(hostId);
      return next;
    });
  }, []);

  const unregisterHost = useCallback((hostId: string) => {
    if (hostId === ROOT_TOAST_HOST) {
      return;
    }

    setRegisteredHosts((current) => {
      if (!current.has(hostId)) {
        return current;
      }

      const next = new Set(current);
      next.delete(hostId);
      return next;
    });

    setToast((current) =>
      current?.hostId === hostId
        ? {
            ...current,
            hostId: ROOT_TOAST_HOST,
          }
        : current
    );
  }, []);

  const showToastForHost = useCallback((hostId: string, input: ToastInput) => {
    nextId.current += 1;

    setToast({
      durationMs: input.durationMs ?? 2800,
      hostId: registeredHosts.has(hostId) ? hostId : ROOT_TOAST_HOST,
      id: nextId.current,
      message: input.message,
      tone: input.tone ?? 'info',
    });
  }, [registeredHosts]);

  const value = useMemo<ToastContextValue>(
    () => ({
      hideToast,
      registerHost,
      showToastForHost,
      toast,
      unregisterHost,
    }),
    [hideToast, registerHost, showToastForHost, toast, unregisterHost]
  );

  return (
    <ToastContext.Provider value={value}>
      <ToastHostContext.Provider value={ROOT_TOAST_HOST}>
        <View style={styles.providerRoot}>
          {children}
          <ToastViewport />
        </View>
      </ToastHostContext.Provider>
    </ToastContext.Provider>
  );
}

export function ToastHost({
  children,
  enabled = true,
  hostId,
}: {
  children: ReactNode;
  enabled?: boolean;
  hostId: string;
}) {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('ToastHost must be used inside ToastProvider.');
  }

  const { registerHost, unregisterHost } = context;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    registerHost(hostId);

    return () => {
      unregisterHost(hostId);
    };
  }, [enabled, hostId, registerHost, unregisterHost]);

  return <ToastHostContext.Provider value={hostId}>{children}</ToastHostContext.Provider>;
}

export function ToastViewport() {
  const context = useContext(ToastContext);
  const hostId = useContext(ToastHostContext);
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  if (!context) {
    throw new Error('ToastViewport must be used inside ToastProvider.');
  }

  const { hideToast, toast } = context;

  if (!toast || toast.hostId !== hostId) {
    return null;
  }

  const toneStyle =
    toast.tone === 'success'
      ? styles.toastSuccess
      : toast.tone === 'error'
        ? styles.toastError
        : styles.toastInfo;
  const iconName =
    toast.tone === 'success'
      ? 'checkmark-circle'
      : toast.tone === 'error'
        ? 'alert-circle'
        : 'information-circle';
  const iconColor =
    toast.tone === 'success'
      ? styles.toastSuccessIcon.color
      : toast.tone === 'error'
        ? styles.toastErrorIcon.color
        : theme.textPrimary;
  const textStyle =
    toast.tone === 'success'
      ? styles.toastTextSuccess
      : toast.tone === 'error'
        ? styles.toastTextError
        : styles.toastTextInfo;

  return (
    <View pointerEvents="box-none" style={styles.toastOverlay}>
      <View
        pointerEvents="box-none"
        style={[
          styles.toastWrap,
          {
            bottom: insets.bottom + 16 + (hostId === ROOT_TOAST_HOST ? ROOT_TOAST_BOTTOM_OFFSET : 0),
          },
        ]}
      >
        <Pressable onPress={hideToast} style={[styles.toast, toneStyle]}>
          <Ionicons color={iconColor} name={iconName} size={18} />
          <Text style={[styles.toastText, textStyle]}>{toast.message}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  const hostId = useContext(ToastHostContext);

  if (!context) {
    throw new Error('useToast must be used inside ToastProvider.');
  }

  const { hideToast, showToastForHost } = context;

  return useMemo<{
    hideToast: () => void;
    showToast: (input: ToastInput) => void;
  }>(
    () => ({
      hideToast,
      showToast: (input) => {
        showToastForHost(hostId, input);
      },
    }),
    [hideToast, hostId, showToastForHost]
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>['theme']) {
  return StyleSheet.create({
    providerRoot: {
      flex: 1,
    },
    toast: {
      alignItems: 'center',
      borderRadius: 18,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      maxWidth: 520,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    toastError: {
      backgroundColor: theme.danger,
      borderColor: theme.danger,
    },
    toastErrorIcon: {
      color: '#fff4f7',
    },
    toastInfo: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
    },
    toastOverlay: {
      ...StyleSheet.absoluteFillObject,
    },
    toastSuccess: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
    },
    toastSuccessIcon: {
      color: theme.isDark ? '#7fe0a3' : '#2f8a55',
    },
    toastText: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      lineHeight: 19,
    },
    toastTextError: {
      color: '#fff4f7',
    },
    toastTextInfo: {
      color: theme.textPrimary,
    },
    toastTextSuccess: {
      color: theme.textPrimary,
    },
    toastWrap: {
      alignItems: 'center',
      left: 16,
      position: 'absolute',
      right: 16,
    },
  });
}

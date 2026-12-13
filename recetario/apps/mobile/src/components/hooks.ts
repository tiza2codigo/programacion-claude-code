import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

/**
 * Vuelve a pedir los datos cada vez que se vuelve a la pantalla (CA-05.4). Las pestañas siguen
 * montadas al cambiar de una a otra; la primera vez ya los pide la propia consulta.
 */
export function useRefreshOnFocus(refetch: () => unknown) {
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refetch();
    }, [refetch]),
  );
}

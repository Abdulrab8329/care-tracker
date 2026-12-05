/**
 * CareTracker Mobile — Main Application Root
 */

import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';

function App({ fromAlarm }: { fromAlarm?: boolean }) {
  return (
    <SafeAreaProvider>
      <RootNavigator fromAlarm={!!fromAlarm} />
    </SafeAreaProvider>
  );
}

export default App;

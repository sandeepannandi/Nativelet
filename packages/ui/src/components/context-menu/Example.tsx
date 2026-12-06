import React from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { ContextMenu } from './ContextMenu';

export default function Example() {
  return (
    <SafeAreaView style={styles.screen}>
      <ContextMenu />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
});

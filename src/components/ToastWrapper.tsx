// src/components/ToastWrapper.tsx
import React from 'react';
// @ts-ignore
const Toast = require('react-native-toast-message').default;

export default function ToastWrapper(props: any) {
  return <Toast {...props} />;
}

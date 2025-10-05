import React from "react";
import { View, Text, ScrollView } from "react-native";

type Props = { children: React.ReactNode };
type State = { error: Error | null; info?: React.ErrorInfo };

export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.log("[ErrorBoundary] error:", error);
    console.log("[ErrorBoundary] componentStack:", info.componentStack);
    this.setState({ info });
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={{ fontWeight: "800", fontSize: 18, marginBottom: 8 }}>
          Oops – render failed
        </Text>
        <Text selectable style={{ marginBottom: 12 }}>
          {String(this.state.error?.message)}
        </Text>
        <View style={{ backgroundColor: "rgba(0,0,0,0.05)", padding: 12, borderRadius: 8 }}>
          <Text selectable>{this.state.info?.componentStack}</Text>
        </View>
      </ScrollView>
    );
  }
}

// src/components/AppErrorBoundary.tsx
import React from "react";
import { View, Text } from "react-native";

export class AppErrorBoundary extends React.Component<any, { hasError: boolean }> {
  constructor(props:any){ super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError(){ return { hasError: true }; }
  componentDidCatch(err:any, info:any){ console.warn("UI Error:", err, info); }
  render(){
    if(this.state.hasError){
      return <View style={{flex:1, alignItems:"center", justifyContent:"center", padding:24}}>
        <Text style={{ fontSize:16, fontWeight:"600", marginBottom:8 }}>Something went wrong</Text>
        <Text>Please return to the previous screen.</Text>
      </View>;
    }
    return this.props.children;
  }
}

// declarations.d.ts

declare module 'react-native-vector-icons/Icon' {
  import { Component } from 'react';
  import { TextStyle, ViewStyle } from 'react-native';

  export interface IconProps {
    name: string;
    size?: number;
    color?: string;
    style?: TextStyle | ViewStyle;
  }

  export class Icon extends Component<IconProps> {}
  export default Icon;
}

declare module 'react-native-vector-icons/FontAwesome' {
  import Icon from 'react-native-vector-icons/Icon';
  export default Icon;
}

declare module 'react-native-vector-icons/MaterialIcons' {
  import Icon from 'react-native-vector-icons/Icon';
  export default Icon;
}

declare module 'react-native-vector-icons/Ionicons' {
  import Icon from 'react-native-vector-icons/Icon';
  export default Icon;
}

declare module '@tensorflow/tfjs';
declare module '@tensorflow-models/body-pix';
declare module 'expo-image-manipulator';
declare module '@tensorflow/tfjs-react-native';

// declarations.d.ts
declare module '*.json' {
  const value: any;
  export default value;
}


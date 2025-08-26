// assets/images.ts
type Img = any; // keep it simple for RN requires

export const images: {
  logo: Img;
  splashArt: Img;
  headerIcon: Img;   // <-- add this
} = {
  logo: require("./images/logo.png"),            // keep your existing file
  splashArt: require("./images/splash-art.png"), // keep your existing file
  headerIcon: require("./images/ws-header-icon.png"), // <-- new export
};

/// <reference types="vite/client" />

declare const __STATIC_DEMO__: boolean;

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

declare module '@google/model-viewer/dist/model-viewer.min.js';

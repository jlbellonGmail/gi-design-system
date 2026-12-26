// esbuild loads .svg imports as their text (apps/shell/scripts/build.mjs).
declare module '*.svg' {
  const content: string;
  export default content;
}

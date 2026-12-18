// Injected from desktop/package.json when the main process is bundled.
declare const __CIEL_BUILD_CODE__: number;
export const BUILD_CODE = typeof __CIEL_BUILD_CODE__ === 'number' ? __CIEL_BUILD_CODE__ : 3;

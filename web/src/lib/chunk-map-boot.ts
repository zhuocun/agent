// Inline boot script. It must run before the Turbopack runtime so a later
// retry can find the chunk-load Maps the runtime creates at startup.
// Restore the native Map as soon as that runtime exists, so later app Maps
// are not captured.
export const CHUNK_MAP_BOOT = `(function(){if(window.__oluneChunkMaps)return;var OrigMap=window.Map;var maps=[];function WrappedMap(iterable){var m=iterable===void 0?new OrigMap():new OrigMap(iterable);maps.push(m);return m}WrappedMap.prototype=OrigMap.prototype;Object.setPrototypeOf(WrappedMap,OrigMap);if(OrigMap.groupBy)WrappedMap.groupBy=OrigMap.groupBy.bind(OrigMap);window.Map=WrappedMap;window.__oluneChunkMaps=maps;window.__oluneOrigMap=OrigMap;var n=0;function restore(){n+=1;if((globalThis.TURBOPACK&&maps.length)||n>=200){window.Map=OrigMap;return}setTimeout(restore,10)}setTimeout(restore,0)})();`;

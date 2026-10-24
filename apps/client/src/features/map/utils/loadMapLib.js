import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

let mapLib;

// react-map-gl 8 reads the camera from map.transform, which maplibre-gl 6
// removed. Rebuild the fields it reads from the public API; skipped once
// maplibre-gl exposes transform again.
const restoreMapTransform = (Map) => {
  if ("transform" in Map.prototype) return;

  Object.defineProperty(Map.prototype, "transform", {
    configurable: true,
    get() {
      const container = this.getContainer();
      return {
        center: this.getCenter(),
        zoom: this.getZoom(),
        pitch: this.getPitch(),
        bearing: this.getBearing(),
        padding: this.getPadding(),
        width: container.clientWidth,
        height: container.clientHeight,
      };
    },
  });
};

// maplibre-gl 6 can't find its worker inside a Vite bundle, so point it at the
// one Vite emits. The dynamic import keeps maplibre-gl in its own chunk.
export const loadMapLib = () =>
  (mapLib ??= import("maplibre-gl").then((maplibregl) => {
    maplibregl.setWorkerUrl(workerUrl);
    restoreMapTransform(maplibregl.Map);
    return maplibregl;
  }));

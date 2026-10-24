import { describe, it, expect, vi } from "vitest";
import { loadMapLib } from "./loadMapLib";

vi.mock("maplibre-gl", () => {
  class Map {
    getContainer = () => ({ clientWidth: 800, clientHeight: 600 });
    getCenter = () => ({ lng: 21.4, lat: 42 });
    getZoom = () => 16;
    getPitch = () => 45;
    getBearing = () => 10;
    getPadding = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
  }
  return { Map, setWorkerUrl: vi.fn() };
});

describe("loadMapLib", () => {
  it("points maplibre-gl at the bundled worker", async () => {
    const maplibregl = await loadMapLib();

    expect(maplibregl.setWorkerUrl).toHaveBeenCalledWith(
      expect.stringContaining("maplibre-gl-worker"),
    );
  });

  it("gives maps the transform that react-map-gl reads", async () => {
    const { Map } = await loadMapLib();

    expect(new Map().transform).toEqual({
      center: { lng: 21.4, lat: 42 },
      zoom: 16,
      pitch: 45,
      bearing: 10,
      padding: { top: 0, bottom: 0, left: 0, right: 0 },
      width: 800,
      height: 600,
    });
  });

  it("loads maplibre-gl once", () => {
    expect(loadMapLib()).toBe(loadMapLib());
  });
});

import { useEffect, useMemo, useState, type RefObject } from "react";
import GeoJSON from "ol/format/GeoJSON";
import type Map from "ol/Map";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { Circle, Fill, Stroke, Style } from "ol/style";

import { isObject } from "@/utils/common";
import type { MapLayerConfig } from "@/utils/field";

const geoJsonFormat = new GeoJSON();
const selectableStyle = createOverlayStyle("#a05200", "rgba(255, 166, 0, 0.2)");
const referenceStyle = createOverlayStyle(
  "#087f5b",
  "rgba(18, 184, 134, 0.15)",
);

export function useMapLayers(
  mapRef: RefObject<Map | null>,
  configuration: unknown,
) {
  const { layers, configurationWarnings } = useMemo(
    () => readMapLayerConfiguration(configuration),
    [configuration],
  );
  const [failures, setFailures] = useState<{
    layers: MapLayerConfig[];
    failed: MapLayerConfig[];
  }>();

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layers.length) {
      return;
    }

    const controller = new AbortController();
    const overlays = layers.map((config) => {
      const source = new VectorSource();
      const layer = new VectorLayer({
        source,
        properties: { selectable: config.selectable },
        style: config.selectable ? selectableStyle : referenceStyle,
      });
      map.addLayer(layer);

      void loadGeoJson(config.url, controller.signal)
        .then((features) => {
          if (!controller.signal.aborted) {
            source.addFeatures(features);
            if (config.attribution) {
              // OpenLayers renders source attributions as HTML.
              const label = document.createElement("span");
              label.textContent = config.attribution;
              source.setAttributions(label.innerHTML);
            }
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setFailures((previous) => ({
              layers,
              failed: [
                ...(previous?.layers === layers ? previous.failed : []),
                config,
              ],
            }));
          }
        });
      return layer;
    });

    return () => {
      controller.abort();
      overlays.forEach((layer) => map.removeLayer(layer));
    };
  }, [layers, mapRef]);

  const failedLayers = failures?.layers === layers ? failures.failed : [];
  return {
    hasSelectableLayers: layers.some((layer) => layer.selectable),
    warnings: [
      ...configurationWarnings,
      ...layers
        .filter((layer) => failedLayers.includes(layer))
        .map(({ title }) => `Could not load map layer “${title}”.`),
    ],
  };
}

function readMapLayerConfiguration(configuration: unknown) {
  const layers: MapLayerConfig[] = [];
  const configurationWarnings: string[] = [];
  if (configuration === undefined) {
    return { layers, configurationWarnings };
  }
  if (!Array.isArray(configuration)) {
    configurationWarnings.push("Expected x-ui-map.layers to be an array.");
    return { layers, configurationWarnings };
  }

  configuration.forEach((entry: unknown, index) => {
    const config = isObject(entry) ? entry : {};
    const title = typeof config.title === "string" ? config.title.trim() : "";
    const url = typeof config.url === "string" ? config.url.trim() : "";
    if (!title || config.type !== "geojson" || !url) {
      configurationWarnings.push(
        `Invalid map layer ${title ? `“${title}”` : index + 1}. Expected a title, type “geojson”, and URL.`,
      );
      return;
    }
    layers.push({
      title,
      type: config.type,
      url,
      selectable: config.selectable === true,
      attribution:
        typeof config.attribution === "string"
          ? config.attribution.trim()
          : undefined,
    });
  });
  return { layers, configurationWarnings };
}

async function loadGeoJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`GeoJSON request failed with status ${response.status}`);
  }
  return geoJsonFormat.readFeatures(await response.json(), {
    dataProjection: "EPSG:4326",
    featureProjection: "EPSG:3857",
  });
}

function createOverlayStyle(color: string, fill: string) {
  return new Style({
    stroke: new Stroke({ color, width: 2 }),
    fill: new Fill({ color: fill }),
    image: new Circle({
      radius: 5,
      fill: new Fill({ color }),
      stroke: new Stroke({ color: "white", width: 1 }),
    }),
  });
}

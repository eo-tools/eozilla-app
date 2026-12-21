import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Stack, useComputedColorScheme } from "@mantine/core";
import {
  IconPointer,
  IconPolygon,
  IconRectangle,
  IconTrash,
} from "@tabler/icons-react";

import Feature from "ol/Feature";
import Map from "ol/Map";
import type MapBrowserEvent from "ol/MapBrowserEvent";
import View from "ol/View";
import { equals } from "ol/array";
import { clone, scaleFromCenter } from "ol/extent";
import type Geometry from "ol/geom/Geometry";
import { fromExtent } from "ol/geom/Polygon";
import Draw, { createBox } from "ol/interaction/Draw";
import Modify from "ol/interaction/Modify";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import OSM from "ol/source/OSM";
import VectorSource from "ol/source/Vector";
import WKT from "ol/format/WKT";
import { transformExtent } from "ol/proj";
import { Fill, Stroke, Style } from "ol/style";
import "ol/ol.css";
import "./MapField.css";

import { FieldShell } from "./FieldShell";
import { useMapLayers } from "./mapFieldLayers";
import type { Field } from "@/utils/field";

type BBox = [number, number, number, number];

type MapValueType = "wkt" | "bbox";

interface MapFieldProps {
  field: Field;
  value: string | number[];
  onChange: (value: string | BBox) => void;
  hideLabel?: boolean;
  valueType?: MapValueType;
  disabled?: boolean;
}

type DrawMode = "polygon" | "rectangle";
type MapTool = DrawMode | "pick";
type DrawSketchState = {
  sketchFeature_: unknown;
  sketchPoint_: unknown;
  updateSketchFeatures_: () => void;
};

const wktFormat = new WKT();

const polygonStyle = new Style({
  stroke: new Stroke({
    color: "#1c7ed6",
    width: 2,
  }),
  fill: new Fill({
    color: "rgba(28, 126, 214, 0.12)",
  }),
});

const activeControlStyle = {
  backgroundColor: "rgba(116, 192, 252, 0.35)",
  color: "#1c7ed6",
} as const;

export function MapField({
  field,
  value,
  onChange,
  hideLabel,
  valueType = "wkt",
  disabled = false,
}: MapFieldProps) {
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const pendingMapValue = useRef<string | BBox | undefined>(undefined);
  const syncedValue = useRef<
    { valueType: MapValueType; value: MapFieldProps["value"] } | undefined
  >(undefined);
  const vectorSource = useMemo(() => new VectorSource(), []);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tool, setTool] = useState<MapTool>("rectangle");
  const colorScheme = useComputedColorScheme();
  const hasGeometry = hasMapValue(valueType, value);
  const commitMapValue = useCallback(
    (nextValue: string | BBox) => {
      pendingMapValue.current = nextValue;
      setErrorMessage(null);
      onChange(nextValue);
    },
    [onChange],
  );
  const handleDelete = () => {
    commitMapValue(valueType === "bbox" ? [0, 0, 0, 0] : "");
  };

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current) {
      return;
    }

    const layer = new VectorLayer({
      source: vectorSource,
      style: polygonStyle,
      zIndex: 1,
    });
    const backgroundLayer = new TileLayer({
      className: "map-field-basemap",
      source: new OSM(),
    });
    const map = new Map({
      target: mapElementRef.current,
      layers: [backgroundLayer, layer],
      view: new View({
        center: [0, 0],
        zoom: 2,
      }),
    });

    mapRef.current = map;

    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
      syncedValue.current = undefined;
      pendingMapValue.current = undefined;
    };
  }, [vectorSource]);

  const { hasSelectableLayers, warnings } = useMapLayers(
    mapRef,
    field.map?.layers,
  );
  const picking = tool === "pick" && hasSelectableLayers;
  const drawMode =
    valueType === "wkt" && tool === "polygon" ? tool : "rectangle";

  useEffect(() => {
    const map = mapRef.current;
    if (!map || disabled) {
      return;
    }

    if (picking) {
      const handlePick = (event: MapBrowserEvent) => {
        const nextValue = map.forEachFeatureAtPixel(
          event.pixel,
          (feature) => {
            if (!(feature instanceof Feature)) {
              return;
            }
            if (
              valueType === "wkt" &&
              !isPolygonGeometry(feature.getGeometry())
            ) {
              return;
            }
            const value = getValueFromFeature(feature, valueType);
            return Array.isArray(value) && !hasArea(value) ? undefined : value;
          },
          { layerFilter: (layer) => layer.get("selectable") === true },
        );
        if (nextValue !== undefined) {
          commitMapValue(nextValue);
        }
      };
      map.on("singleclick", handlePick);
      return () => map.un("singleclick", handlePick);
    }

    const modify = new Modify({
      source: vectorSource,
    });
    modify.on("modifyend", (event) => {
      const feature = event.features.item(0);
      if (!feature) {
        return;
      }
      syncValueFromFeature(feature, valueType, commitMapValue);
    });
    map.addInteraction(modify);

    return () => {
      map.removeInteraction(modify);
    };
  }, [commitMapValue, disabled, picking, valueType, vectorSource]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || disabled || picking) {
      return;
    }

    const draw = createDrawInteraction(drawMode);
    draw.on("drawend", (event) => {
      syncValueFromFeature(event.feature, valueType, commitMapValue);
    });
    map.addInteraction(draw);

    const cleanupHoverPointerHandlers = setupHoverPointerHandlers(draw, map);

    return () => {
      cleanupHoverPointerHandlers();
      map.removeInteraction(draw);
    };
  }, [commitMapValue, disabled, drawMode, picking, valueType]);

  useEffect(() => {
    const previous = syncedValue.current;
    const valueChanged =
      previous?.valueType !== valueType ||
      !equalMapValues(value, previous.value);
    let viewToFit: View | undefined;
    if (valueChanged) {
      // The form sends map edits back as a controlled value, which may be a new array.
      if (!equalMapValues(value, pendingMapValue.current)) {
        viewToFit = mapRef.current?.getView();
      }
      syncedValue.current = { valueType, value };
      pendingMapValue.current = undefined;
    }

    if (valueType === "bbox") {
      syncBBoxSourceFromValue(value, vectorSource, setErrorMessage, viewToFit);
      return;
    }

    syncSourceFromValue(value, vectorSource, setErrorMessage, viewToFit);
  }, [valueType, value, vectorSource]);

  return (
    <FieldShell field={field} hideLabel={hideLabel}>
      <Stack gap="xs">
        <Box pos="relative">
          <Box
            ref={mapElementRef}
            data-map-color-scheme={colorScheme}
            style={{
              height: 320,
              overflow: "hidden",
            }}
          />
          {valueType === "wkt" || hasSelectableLayers || hasGeometry ? (
            <Box
              className="ol-unselectable ol-control"
              style={{
                position: "absolute",
                top: "4.5em",
                left: ".5em",
                zIndex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "2px",
              }}
            >
              {valueType === "wkt" || hasSelectableLayers ? (
                <button
                  type="button"
                  aria-label="Draw rectangle"
                  aria-pressed={!picking && drawMode === "rectangle"}
                  title="Draw rectangle"
                  disabled={disabled}
                  onClick={() => setTool("rectangle")}
                  style={
                    !picking && drawMode === "rectangle"
                      ? activeControlStyle
                      : undefined
                  }
                >
                  <IconRectangle size={14} />
                </button>
              ) : null}
              {valueType === "wkt" ? (
                <button
                  type="button"
                  aria-label="Draw polygon"
                  aria-pressed={drawMode === "polygon"}
                  title="Draw polygon"
                  disabled={disabled}
                  onClick={() => setTool("polygon")}
                  style={
                    drawMode === "polygon" ? activeControlStyle : undefined
                  }
                >
                  <IconPolygon size={14} />
                </button>
              ) : null}
              {hasSelectableLayers ? (
                <button
                  type="button"
                  aria-label="Pick feature"
                  aria-pressed={picking}
                  title="Pick feature"
                  disabled={disabled}
                  onClick={() => setTool("pick")}
                  style={picking ? activeControlStyle : undefined}
                >
                  <IconPointer size={14} />
                </button>
              ) : null}
              {hasGeometry ? (
                <button
                  type="button"
                  aria-label="Delete geometry"
                  title="Delete geometry"
                  disabled={disabled}
                  onClick={handleDelete}
                >
                  <IconTrash size={14} />
                </button>
              ) : null}
            </Box>
          ) : null}
        </Box>
        {errorMessage ? (
          <Alert color="yellow" variant="light" py="xs">
            {errorMessage}
          </Alert>
        ) : null}
        {warnings.map((warning, index) => (
          <Alert key={index} color="yellow" variant="light" py="xs">
            {warning}
          </Alert>
        ))}
      </Stack>
    </FieldShell>
  );
}

function syncSourceFromValue(
  value: string | number[],
  source: VectorSource,
  setErrorMessage: (message: string | null) => void,
  viewToFit: View | undefined,
) {
  source.clear();

  const trimmedValue = typeof value === "string" ? value.trim() : "";

  if (!trimmedValue) {
    setErrorMessage(null);
    return;
  }

  try {
    const feature = wktFormat.readFeature(trimmedValue, {
      dataProjection: "EPSG:4326",
      featureProjection: "EPSG:3857",
    });
    if (!isPolygonGeometry(feature.getGeometry())) {
      setErrorMessage("Expected a POLYGON or MULTIPOLYGON WKT value.");
      return;
    }

    source.addFeature(feature);
    fitViewToFeature(viewToFit, feature);
    setErrorMessage(null);
  } catch {
    setErrorMessage(
      "Invalid geometry string. Expected POLYGON or MULTIPOLYGON WKT.",
    );
  }
}

function syncBBoxSourceFromValue(
  value: string | number[],
  source: VectorSource,
  setErrorMessage: (message: string | null) => void,
  viewToFit: View | undefined,
) {
  source.clear();

  if (!Array.isArray(value) || !isBBox(value)) {
    setErrorMessage("Expected bbox value [minLon, minLat, maxLon, maxLat].");
    return;
  }

  if (!hasArea(value)) {
    setErrorMessage(null);
    return;
  }

  try {
    const feature = new Feature({
      geometry: fromExtent(transformExtent(value, "EPSG:4326", "EPSG:3857")),
    });
    source.addFeature(feature);
    fitViewToFeature(viewToFit, feature);
    setErrorMessage(null);
  } catch {
    setErrorMessage("Invalid bbox value [minLon, minLat, maxLon, maxLat].");
  }
}

function fitViewToFeature(view: View | undefined, feature: Feature) {
  const geometry = feature.getGeometry();
  if (!view || !geometry) {
    return;
  }

  const extent = clone(geometry.getExtent());
  scaleFromCenter(extent, 3);
  view.fit(extent);
}

function syncValueFromFeature(
  feature: Feature,
  valueType: MapValueType,
  onChange: (value: string | BBox) => void,
) {
  const value = getValueFromFeature(feature, valueType);
  if (value !== undefined) {
    onChange(value);
  }
}

function equalMapValues(
  value: MapFieldProps["value"],
  other: MapFieldProps["value"] | undefined,
) {
  return (
    value === other ||
    (Array.isArray(value) && Array.isArray(other) && equals(value, other))
  );
}

function getValueFromFeature(
  feature: Feature,
  valueType: MapValueType,
): string | BBox | undefined {
  const geometry = feature.getGeometry();
  if (!geometry || !geometry.getExtent().every(Number.isFinite)) {
    return;
  }

  if (valueType === "bbox") {
    const extent = transformExtent(
      geometry.getExtent(),
      "EPSG:3857",
      "EPSG:4326",
    );
    return [extent[0], extent[1], extent[2], extent[3]];
  }

  return wktFormat.writeFeature(feature, {
    dataProjection: "EPSG:4326",
    featureProjection: "EPSG:3857",
    decimals: 6,
  });
}

function isPolygonGeometry(geometry: Geometry | undefined) {
  const type = geometry?.getType();
  return type === "Polygon" || type === "MultiPolygon";
}

function hasMapValue(valueType: MapValueType, value: string | number[]) {
  return valueType === "bbox"
    ? Array.isArray(value) && isBBox(value) && hasArea(value)
    : typeof value === "string" && value.trim().length > 0;
}

function isBBox(value: number[]): value is BBox {
  return value.length === 4 && value.every(Number.isFinite);
}

function hasArea([minLon, minLat, maxLon, maxLat]: BBox) {
  return minLon !== maxLon && minLat !== maxLat;
}

function createDrawInteraction(drawMode: DrawMode) {
  return new Draw(
    drawMode === "rectangle"
      ? {
          type: "Circle",
          geometryFunction: createBox(),
        }
      : {
          type: "Polygon",
        },
  );
}

function setupHoverPointerHandlers(draw: Draw, map: Map) {
  // OpenLayers keeps this pointer in the draw sketch overlay, not DOM cursor state.
  const hoverPointerSource = draw.getOverlay().getSource();
  const drawSketchState = getDrawSketchState(draw);
  const targetElement = map.getTargetElement();

  const handlePointerLeave = () => {
    if (!hoverPointerSource || isDrawInProgress(drawSketchState)) {
      return;
    }

    // Otherwise the idle hover pointer stays visible outside the map.
    hoverPointerSource.clear(true);
  };

  const handlePointerEnter = () => {
    if (!hasHoverPointer(drawSketchState)) {
      return;
    }

    // Otherwise it stays hidden until OpenLayers updates the sketch again.
    drawSketchState.updateSketchFeatures_();
  };

  targetElement.addEventListener("mouseleave", handlePointerLeave);
  targetElement.addEventListener("mouseenter", handlePointerEnter);

  return () => {
    targetElement.removeEventListener("mouseleave", handlePointerLeave);
    targetElement.removeEventListener("mouseenter", handlePointerEnter);
    hoverPointerSource?.clear(true);
  };
}

function isDrawInProgress(draw: DrawSketchState) {
  return Boolean(draw.sketchFeature_);
}

function hasHoverPointer(draw: DrawSketchState) {
  return !isDrawInProgress(draw) && Boolean(draw.sketchPoint_);
}

function getDrawSketchState(draw: Draw) {
  return draw as unknown as DrawSketchState;
}

import { MantineProvider } from "@mantine/core";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Collection from "ol/Collection";
import Feature from "ol/Feature";
import Map from "ol/Map";
import MapBrowserEvent from "ol/MapBrowserEvent";
import View from "ol/View";
import { getHeight, getWidth } from "ol/extent";
import { fromExtent } from "ol/geom/Polygon";
import Modify, { ModifyEvent } from "ol/interaction/Modify";
import Draw, { DrawEvent } from "ol/interaction/Draw";
import VectorLayer from "ol/layer/Vector";
import { fromLonLat, transformExtent } from "ol/proj";

import { getFieldFromSchema } from "@/utils/field";
import type { JsonSchema, JsonValue } from "@/utils/json";
import sampleAreas from "@/schema2ui/data/map-areas.json";
import { SchemaForm } from "./SchemaForm";

const reference = {
  type: "Polygon",
  coordinates: [
    [
      [-48, -12],
      [48, -12],
      [48, 12],
      [-48, 12],
      [-48, -12],
    ],
  ],
};

const mapSchemas = {
  wkt: { type: "string", format: "wkt" },
  bbox: {
    type: "array",
    format: "bbox",
    items: { type: "number" },
    minItems: 4,
    maxItems: 4,
    "x-ui-widget": "editor",
  },
} satisfies Record<"wkt" | "bbox", JsonSchema>;

describe.skipIf(typeof document === "undefined")("MapField", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    container.style.width = "520px";
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["wkt", "bbox"] as const)(
    "picks a multipolygon for %s and keeps the editor usable when a layer fails",
    async (valueType) => {
      const areasAttribution = "© Areas & <b>Survey</b>";
      const referenceAttribution = "© Reference data";
      const field = getFieldFromSchema("area", {
        ...mapSchemas[valueType],
        "x-ui-map": {
          layers: [
            {
              title: "Areas",
              type: "geojson",
              url: "/areas",
              selectable: true,
              attribution: areasAttribution,
            },
            {
              title: "Reference",
              type: "geojson",
              url: "/reference",
              attribution: referenceAttribution,
            },
            {
              title: "Unavailable",
              type: "geojson",
              url: "/unavailable",
              attribution: "© Unavailable data",
            },
            { title: "Invalid GeoJSON", type: "geojson", url: "/invalid" },
          ],
        },
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (url === "/areas") return Response.json(sampleAreas.features[0]);
          if (url === "/reference") return Response.json(reference);
          if (url === "/invalid") return Response.json({ type: "unknown" });
          return new Response(null, { status: 404 });
        }),
      );
      const onChange = vi.fn();
      function Form() {
        const [value, setValue] = useState<JsonValue>(
          valueType === "wkt" ? "" : [0, 0, 0, 0],
        );
        return (
          <MantineProvider>
            <SchemaForm
              field={field}
              value={value}
              onChange={(nextValue) => {
                setValue(nextValue);
                onChange(nextValue);
              }}
            />
          </MantineProvider>
        );
      }

      const addLayer = vi.spyOn(Map.prototype, "addLayer");
      await act(async () => root.render(<Form />));
      const map = addLayer.mock.contexts[0] as Map;
      map.getLayers().item(0).setVisible(false);
      map.renderSync();
      expect(container.textContent).toContain(
        "Could not load map layer “Unavailable”.",
      );
      expect(container.textContent).toContain(
        "Could not load map layer “Invalid GeoJSON”.",
      );
      await expect
        .poll(() =>
          Array.from(
            container.querySelectorAll(".ol-attribution li"),
            (item) => item.textContent,
          ),
        )
        .toEqual([areasAttribution, referenceAttribution]);

      await act(async () => clickControl(container, "Pick feature"));
      const interactions = map.getInteractions().getArray();
      expect(
        interactions.some((interaction) => interaction instanceof Draw),
      ).toBe(false);
      expect(
        interactions.some((interaction) => interaction instanceof Modify),
      ).toBe(false);

      await act(async () => pickAt(map, [-36, 0]));
      expect(onChange).not.toHaveBeenCalled();

      const fit = vi.spyOn(map.getView(), "fit");
      await act(async () => pickAt(map, [0, 0]));
      expect(fit).not.toHaveBeenCalled();
      expect(onChange).toHaveBeenCalledTimes(1);
      const pickedValue = onChange.mock.calls[0][0];
      if (valueType === "wkt") {
        expect(pickedValue).toBe(
          "MULTIPOLYGON(((-12 -6,12 -6,12 6,-12 6,-12 -6)),((24 0,28 0,28 6,24 6,24 0)))",
        );
      } else {
        const expected = [-12, -6, 28, 6];
        expected.forEach((coordinate, index) => {
          expect(pickedValue[index]).toBeCloseTo(coordinate, 6);
        });
      }

      const vectorLayers = map
        .getLayers()
        .getArray()
        .filter((layer) => layer instanceof VectorLayer);
      const [valueLayer, ...overlays] = vectorLayers;
      const geometry = valueLayer.getSource()?.getFeatures()[0]?.getGeometry();
      expect(geometry?.getType()).toBe(
        valueType === "wkt" ? "MultiPolygon" : "Polygon",
      );
      expect(
        overlays.every(
          (overlay) => (overlay.getZIndex() ?? 0) < valueLayer.getZIndex()!,
        ),
      ).toBe(true);

      await act(async () => clickControl(container, "Draw rectangle"));
      expect(
        interactions.some((interaction) => interaction instanceof Draw),
      ).toBe(true);
      expect(
        interactions.some((interaction) => interaction instanceof Modify),
      ).toBe(true);
    },
  );

  it.each(["wkt", "bbox"] as const)(
    "fits three times the initial and external %s bounds and keeps the view during map edits",
    async (valueType) => {
      const field = getFieldFromSchema("area", {
        ...mapSchemas[valueType],
        "x-ui-map": {},
      });
      const initialValue =
        valueType === "wkt"
          ? "POLYGON((7 48,7.001 48,7.001 48.001,7 48.001,7 48))"
          : [7, 48, 7.001, 48.001];
      const onChange = vi.fn((value: JsonValue) => {
        renderValue(Array.isArray(value) ? [...value] : value);
      });
      function renderValue(value: JsonValue) {
        root.render(
          <MantineProvider>
            <SchemaForm field={field} value={value} onChange={onChange} />
          </MantineProvider>,
        );
      }

      const fit = vi.spyOn(View.prototype, "fit");
      const addInteraction = vi.spyOn(Map.prototype, "addInteraction");
      await act(async () => renderValue(initialValue));
      expect(fit).toHaveBeenCalledTimes(1);

      const map = addInteraction.mock.contexts[0] as Map;
      map.getLayers().item(0).setVisible(false);
      const [minX, minY, maxX, maxY] = transformExtent(
        [7, 48, 7.001, 48.001],
        "EPSG:4326",
        "EPSG:3857",
      );
      const width = maxX - minX;
      const height = maxY - minY;
      const fittedExtent = [
        minX - width,
        minY - height,
        maxX + width,
        maxY + height,
      ];
      expect(fit).toHaveBeenLastCalledWith(fittedExtent);
      const visibleExtent = map.getView().calculateExtent(map.getSize());
      expect(
        Math.min(
          getWidth(visibleExtent) / width,
          getHeight(visibleExtent) / height,
        ),
      ).toBeCloseTo(3);
      const draw = map
        .getInteractions()
        .getArray()
        .find((item) => item instanceof Draw)!;
      const geometry = fromExtent(
        transformExtent([9, 48, 10, 49], "EPSG:4326", "EPSG:3857"),
      );
      await act(async () => {
        draw.dispatchEvent(new DrawEvent("drawend", new Feature(geometry)));
      });
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(fit).toHaveBeenCalledTimes(1);

      const modify = map
        .getInteractions()
        .getArray()
        .find((item) => item instanceof Modify)!;
      const layer = map
        .getLayers()
        .getArray()
        .find((item) => item instanceof VectorLayer)!;
      const feature = layer.getSource()!.getFeatures()[0];
      await act(async () => {
        feature.getGeometry()!.translate(1000, 1000);
        modify.dispatchEvent(
          new ModifyEvent(
            "modifyend",
            new Collection([feature]),
            new MapBrowserEvent(
              "pointerup",
              map,
              new PointerEvent("pointerup"),
            ),
          ),
        );
      });
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(fit).toHaveBeenCalledTimes(1);

      await act(async () => renderValue(initialValue));
      expect(fit).toHaveBeenCalledTimes(2);
      expect(fit).toHaveBeenLastCalledWith(fittedExtent);
      await act(async () =>
        renderValue(
          Array.isArray(initialValue) ? [...initialValue] : initialValue,
        ),
      );
      expect(fit).toHaveBeenCalledTimes(2);
    },
  );
});

function clickControl(container: HTMLElement, label: string) {
  container
    .querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!
    .click();
}

function pickAt(map: Map, lonLat: number[]) {
  const event = new MapBrowserEvent(
    "singleclick",
    map,
    new PointerEvent("click"),
  );
  event.pixel = map.getPixelFromCoordinate(fromLonLat(lonLat));
  map.dispatchEvent(event);
}

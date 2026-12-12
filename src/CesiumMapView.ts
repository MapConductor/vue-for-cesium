import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  toRaw,
  type PropType,
} from 'vue';
import type { Viewer } from 'cesium';
import {
  MapViewScope,
  MarkerAnimationLayer,
  MapAttributionOverlay,
  InfoBubbleOverlay,
  createMapContextValue,
  mapViewBaseProps,
  provideMapContext,
  provideMapServiceRegistry,
  provideMapViewScope,
  type DefaultSlot,
  type InfoBubbleEntry,
  type MapViewBaseProps,
  type SdkComponent,
} from '@mapconductor/js-sdk-vue';
import {
  useMapViewStyle,
  useCameraRestriction,
  useMapUISettings,
  usePolylineTilingOptions,
  useCircleTilingOptions,
  useMarkerRenderingSupport,
} from '@mapconductor/js-sdk-vue/internal';
import {
  mapViewStateInternal,
  RasterTilePreferenceKey,
  markerIconExtentPx,
  type GeoPoint,
  type GeoRectBounds,
  type MapCameraPosition,
  type MarkerAnimationOverlayEntry,
  type MarkerTilingOptions,
  type PolylineTilingOptions,
  type CircleTilingOptions,
  type OverlayCollector,
} from '@mapconductor/js-sdk-core';
import {
  CesiumProvider,
  type CesiumConfig,
  type CesiumMapViewController,
  type CesiumMapViewStateInterface,
} from '@mapconductor/js-for-cesium';

/** Cesium `Viewer` constructor options, as react-for-cesium's `options` prop. */
type CesiumViewerOptions = NonNullable<ConstructorParameters<typeof Viewer>[1]>;

/**
 * Props of `<CesiumMapView>`. Same names and meaning as react-for-cesium's
 * `CesiumMapViewProps`, except that `class` and `style` (attributes) go on
 * the outer element instead of `className` / `containerStyle`, and the
 * children are the default slot.
 */
export interface CesiumMapViewProps extends MapViewBaseProps<CesiumMapViewStateInterface> {
  options?: CesiumViewerOptions;
  onError?: (error: Error) => void;
  markerTilingOptions?: MarkerTilingOptions;
  /**
   * When to draw polylines as raster tiles ({@link PolylineTilingOptions.Default} if omitted).
   * Read when the map is created; a later value applies from the next time the polylines are
   * handed to the map.
   */
  polylineTilingOptions?: PolylineTilingOptions;
  /**
   * When to draw circles as raster tiles ({@link CircleTilingOptions.Default} if omitted).
   * Read when the map is created; a later value applies from the next time the circles are
   * handed to the map.
   */
  circleTilingOptions?: CircleTilingOptions;
  minZoom?: number;
  maxZoom?: number;
  /** Restricts panning/zooming so the viewport cannot leave this rectangle. */
  restrictBounds?: GeoRectBounds;
}

const fill = { width: '100%', height: '100%' } as const;

/**
 * Port of react-for-cesium's `CesiumMapView`. The globe and its controller
 * come from js-for-cesium; this file only wires them to Vue: the same steps in
 * the same order as the React view, with effects as watchers and the context
 * as provide/inject.
 *
 * Import Cesium's widget CSS once in the app
 * (`import '@mapconductor/vue-for-cesium/style.css'`) and serve Cesium's static
 * assets at `CESIUM_BASE_URL` (see the package README).
 */
export const CesiumMapView = defineComponent({
  name: 'CesiumMapView',
  props: {
    ...mapViewBaseProps<CesiumMapViewStateInterface>(),
    options: Object as PropType<CesiumViewerOptions>,
    onError: Function as PropType<(error: Error) => void>,
    markerTilingOptions: Object as PropType<MarkerTilingOptions>,
    polylineTilingOptions: Object as PropType<PolylineTilingOptions>,
    circleTilingOptions: Object as PropType<CircleTilingOptions>,
    minZoom: Number,
    maxZoom: Number,
    restrictBounds: Object as PropType<GeoRectBounds>,
  },
  setup(props, { slots }) {
    // The view owns its state for its lifetime, as the React view's mount
    // effect does. Unwrapped: the controller and listeners need the object.
    const state = toRaw(props.state);

    const container = ref<HTMLDivElement | null>(null);
    const provider = new CesiumProvider();
    const scope = new MapViewScope();
    const controller = shallowRef<CesiumMapViewController | null>(null);
    const bubbleEntries = shallowRef<InfoBubbleEntry[]>([]);
    const animationEntries = shallowRef<MarkerAnimationOverlayEntry[]>([]);
    const cameraTick = shallowRef(0);
    const bridgeUnsubs: (() => void)[] = [];
    let destroyed = false;

    const context = createMapContextValue({ controller: null, isReady: false, isLoaded: false, state });
    provideMapContext(context);
    provideMapViewScope(scope);
    provideMapServiceRegistry(state.serviceRegistry);

    // 地図の見た目。何が起きるかはこのバックエンドが宣言した能力で決まるので、
    // ここにプロバイダ固有の分岐は無い。
    useMapViewStyle(state, controller, () => props.mapStyle, () => props.onStyleDiagnostics);

    onMounted(() => {
      if (!container.value) return;
      const config: CesiumConfig = {
        container: container.value,
        initCameraPosition: state.cameraPosition,
        mapDesignType: state.mapDesignType,
        options: props.options,
        markerTilingOptions: props.markerTilingOptions,
        polylineTilingOptions: props.polylineTilingOptions,
        circleTilingOptions: props.circleTilingOptions,
        minZoom: props.minZoom,
        maxZoom: props.maxZoom,
        restrictBounds: props.restrictBounds,
      };
      provider.initialize(config).then((raw) => {
        if (destroyed) return;
        const ctrl = raw as CesiumMapViewController;
        mapViewStateInternal(state).setController(ctrl);
        controller.value = ctrl;
        context.controller = ctrl;
        // A design change redraws what the camera overlays read from the design
        // (its attribution), as a camera change does.
        mapViewStateInternal(state).setMapDesignTypeChangeListener(() => { cameraTick.value++; });
        mapViewStateInternal(state).setCameraPositionChangeListener(() => { cameraTick.value++; });
        ctrl.setCameraMoveStartListener((camera: MapCameraPosition) => {
          mapViewStateInternal(state).updateCameraPosition(camera);
          props.onCameraMoveStart?.(camera);
        });
        ctrl.setCameraMoveListener((camera: MapCameraPosition) => {
          mapViewStateInternal(state).updateCameraPosition(camera);
          props.onCameraMove?.(camera);
          cameraTick.value++;
        });
        ctrl.setCameraMoveEndListener((camera: MapCameraPosition) => {
          mapViewStateInternal(state).updateCameraPosition(camera);
          props.onCameraMoveEnd?.(camera);
          cameraTick.value++;
        });
        ctrl.setMapClickListener((point: GeoPoint) => props.onMapClick?.(point));
        ctrl.setMapLongClickListener((point: GeoPoint) => props.onMapLongClick?.(point));
        ctrl.setMapInitializedListener(() => {
          // 地図が出来た時点の実カメラ（visibleRegion 込み）を state へ流し込む。
          const initial = ctrl.getCameraPosition();
          if (initial) mapViewStateInternal(state).updateCameraPosition(initial);
          context.isLoaded = true;
          props.onMapLoaded?.(state);
        });
        for (const overlay of scope.buildRegistry().getAll()) {
          bridgeUnsubs.push(overlay.subscribe((data) => { overlay.render(data, ctrl).catch(console.error); }));
        }
        bridgeUnsubs.push(scope.bubbleCollector.subscribe((entries) => {
          bubbleEntries.value = Array.from(entries.values());
        }));
        ctrl.setMarkerAnimationOverlayHost(scope.markerAnimationStore.start);
        bridgeUnsubs.push(() => ctrl.setMarkerAnimationOverlayHost(null));
        bridgeUnsubs.push(scope.markerAnimationStore.subscribe((entries) => {
          animationEntries.value = entries;
        }));
        const capable = ctrl as unknown as Record<string, (state: never) => unknown>;
        const setup = <S extends { id: string }>(
          collector: OverlayCollector<S>,
          hasMethod: string,
          updateMethod: string,
          onUpdated?: () => void,
        ) => {
          collector.setUpdateHandler((next) => {
            if ((capable[hasMethod] as (value: S) => boolean)?.(next)) {
              void (capable[updateMethod] as (value: S) => Promise<void>)?.(next);
              onUpdated?.();
            }
          });
          bridgeUnsubs.push(() => collector.setUpdateHandler(null));
        };
        setup(scope.markerCollector, 'hasMarker', 'updateMarker', () => { cameraTick.value++; });
        setup(scope.circleCollector, 'hasCircle', 'updateCircle');
        setup(scope.polylineCollector, 'hasPolyline', 'updatePolyline');
        setup(scope.polygonCollector, 'hasPolygon', 'updatePolygon');
        setup(scope.groundImageCollector, 'hasGroundImage', 'updateGroundImage');
        setup(scope.rasterLayerCollector, 'hasRasterLayer', 'updateRasterLayer');
        context.isReady = true;
      }).catch((reason) => {
        if (!destroyed) props.onError?.(reason instanceof Error ? reason : new Error(String(reason)));
      });
    });

    onBeforeUnmount(() => {
      destroyed = true;
      mapViewStateInternal(state).setMapDesignTypeChangeListener(null);
      mapViewStateInternal(state).setCameraPositionChangeListener(null);
      mapViewStateInternal(state).setController(null);
      controller.value = null;
      bridgeUnsubs.forEach((fn) => fn());
      bridgeUnsubs.length = 0;
      provider.destroy();
      // Design changes are applied live via the controller (see the state's
      // `mapDesignType` setter), so the map is never torn down for one.
    });

    useMapUISettings(state, controller);
    usePolylineTilingOptions(controller, () => props.polylineTilingOptions);
    useCircleTilingOptions(controller, () => props.circleTilingOptions);
    // マップ生成時 config だけでなく、prop の変化にも追随させる（android-sdk 相当）。
    useCameraRestriction(controller, () => ({
      cameraRestriction: props.cameraRestriction,
      restrictBounds: props.restrictBounds,
      minZoom: props.minZoom,
      maxZoom: props.maxZoom,
    }));
    // マーカー描画 capability をこのマップのサービスレジストリへ登録する。
    // marker-clustering などの拡張がここから解決する。
    useMarkerRenderingSupport(state, scope, controller);

    // Cesium's WebMercator imagery grid uses 256 CSS-pixel tiles. If the
    // vector-tile layer keeps its shared 512-pixel default, Cesium selects the
    // next detail level and roads and labels render at half the MapLibre size.
    onMounted(() => {
      state.serviceRegistry.put(RasterTilePreferenceKey, { preferredTileSize: 256 });
    });
    onBeforeUnmount(() => {
      state.serviceRegistry.remove(RasterTilePreferenceKey);
    });

    // Everything that moves with the camera, in a component of its own: the
    // React view re-renders as a whole on every camera tick, children
    // included. Here only this part does, and the app's slot is left alone.
    const CameraOverlays = defineComponent({
      name: 'CesiumCameraOverlays',
      setup() {
        return () => {
          void cameraTick.value;
          const ctrl = controller.value;
          if (!ctrl) return null;
          return [
            h(MapAttributionOverlay, {
              scope,
              camera: state.cameraPosition,
              designAttributionRules: state.mapDesignType.attributionRules,
            }),
            animationEntries.value.length > 0
              ? h('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none' } }, [
                  h(MarkerAnimationLayer, {
                    entries: animationEntries.value,
                    resolveScreenOffset: (entry) => ctrl.holder.toScreenOffset(entry.state.position),
                  }),
                ])
              : null,
            bubbleEntries.value.length > 0
              ? h(
                  'div',
                  { style: { position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' } },
                  bubbleEntries.value.map((entry) => {
                    const icon = entry.icon;
                    return h(
                      InfoBubbleOverlay,
                      {
                        key: entry.id,
                        positionOffset: ctrl.holder.toScreenOffset(entry.positionProvider()) ?? { x: -10000, y: -10000 },
                        iconSize: markerIconExtentPx(icon),
                        iconOffset: icon?.anchor ?? { x: 0.5, y: 0.5 },
                        infoAnchorOffset: icon?.infoAnchor ?? { x: 0.5, y: 0.5 },
                        tailOffset: entry.tailOffset,
                        bubbleStyle: { pointerEvents: 'auto' },
                      },
                      { default: () => [entry.content()] },
                    );
                  }),
                )
              : null,
          ];
        };
      },
    });

    return () =>
      h('div', { style: { position: 'relative', ...fill, overflow: 'hidden' } }, [
        h('div', { ref: container, style: fill }),
        h(CameraOverlays),
        slots.default?.(),
      ]);
  },
}) as unknown as SdkComponent<CesiumMapViewProps, DefaultSlot>;

import {
  CesiumMapViewState,
  type CesiumMapViewStateInterface,
  type CesiumMapViewStateParams,
} from '@mapconductor/js-for-cesium';

/**
 * Creates the view state for a `<CesiumMapView>`. The Vue counterpart of
 * react-for-cesium's `useCesiumMapViewState`: call it once in `setup()`.
 *
 * The state is a plain object on purpose. Keep it out of `ref()` /
 * `reactive()` (a deep proxy would wrap the map controller it holds); to
 * follow the camera, use `@camera-move-end` or read `state.cameraPosition`
 * in a handler.
 */
export function useCesiumMapViewState(params: CesiumMapViewStateParams = {}): CesiumMapViewStateInterface {
  return new CesiumMapViewState(params);
}

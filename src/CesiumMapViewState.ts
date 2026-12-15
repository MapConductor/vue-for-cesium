import { useObservedMapViewState } from '@mapconductor/js-sdk-vue/internal';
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
 * `reactive()` (a deep proxy would wrap the map controller it holds).
 * `state.cameraPosition`, `state.mapDesignType` and `state.uiSettings` are
 * reactive reads all the same: a template that reads one follows the map.
 */
export function useCesiumMapViewState(params: CesiumMapViewStateParams = {}): CesiumMapViewStateInterface {
  return useObservedMapViewState(new CesiumMapViewState(params));
}
